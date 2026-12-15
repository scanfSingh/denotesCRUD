# Design: java-daily-practice-slice

## Approach
Same strangler pattern as topics and notes. `getTodayPractice` and `submitDailyPractice` keep their signatures and all Next-owned steps; when `JAVA_API_DAILY_PRACTICE` is on and the shared Java config is valid they call `lib/javaApi/dailyPracticeClient.ts` instead of `lib/dailyPractice/store.ts` for the day/streak data. The Mongo code stays as the else/fallback path, untouched.

### Which side owns what
| Step | Owner | Why |
| --- | --- | --- |
| Flag check, session (`getCurrentUserId`), answer length check, `istDayKey()`, `toView`/`displayStreak` | Next | auth and view shaping stay where the session is; `displayStreak` is a pure read-side formatter, not data work |
| Read day + streak, assign the day (CV topics, topic titles, latest role reads, `pickDailyQuestion`, upsert) | Java | deterministic data work; one round trip on first view |
| `enforceAiUse`, `getLatestSessionRole` (for the scorer), `scorePracticeAnswer` (Gemini/Groq), `AiLimitError`/`AiBudgetError` mapping | Next | LLM and AI spend/limits; never in Java |
| Complete the day (atomic transition) and update the streak (`nextStreak`) | Java | writes Mongo only; takes the already-computed `{answer, score, feedback}` |
| `trackEvent("daily_practice_answered")` | Next | `analyticsEvents`, flag-gated, fire-and-forget; stays |

### Submit split (AI then store)
1. Next: validate, read the day via Java (`getDay`) -> missing: "Open today's question first."; completed: return its view with the streak that came back in the same response.
2. Next: `enforceAiUse`, `getLatestSessionRole`, `scorePracticeAnswer` (all unchanged).
3. Next -> Java: one `complete` request with `{answer, score, feedback}`. This is the only write.
4. Java: atomic `assigned -> completed`; only the winner updates the streak; the response always carries the current day doc, streak and `won`.
5. Next: `void trackEvent`, build the view.

Idempotency and double-apply: the `status:"assigned"` filter makes the transition happen once, and the streak update is performed only by the transition winner, exactly as in Mongo mode. Next sends exactly one `complete` request per user submit and never retries. Because the request may have been applied when the response is lost, there is no Mongo fallback after it is sent. A user retry after an ambiguous failure finds a completed day (early return, no second AI call, no second streak count) or an assigned day (nothing was applied, scored again as today). This also makes two concurrent submits safe (loser gets the winner's doc, `won:false`).

### Day argument
Next computes `istDayKey()` once and sends it as `{day}` in the path. This keeps one submit on one day even if scoring crosses IST midnight (matches today: `today` is fixed before the AI call). Java validates the format and that it is a real date within 2 days of Java's own IST today (defence in depth against a bad or replayed request; Next is the only caller). It never derives the day from the request time itself except for that check.

### Fallback classification
| Call | Class | On `JavaApiNotSent` | On `JavaApiUnavailable` / unexpected 4xx / route-missing 404 | Definite answer |
| --- | --- | --- | --- | --- |
| `javaOpenDay` (POST, idempotent) | read-like | Mongo | Mongo | 200 |
| `javaGetDay` (GET) | read | Mongo | Mongo | 404 `Day not found` -> "no day" |
| `javaCompleteDay` (POST) | **write** | Mongo (nothing sent) | **no fallback**, generic error | 200 `{won}`; 404 `Day not found` -> "Could not save your answer. Please try again." |

Why `open` may fall back although it can write: the write is a `$setOnInsert` upsert on the unique `{userId, day}` key, and the question is a pure function of `(userId, day, pools)`. If Java applied it and the response was lost, the Mongo `findOneAndUpdate` upsert matches the existing doc and returns it unchanged (never overwritten). The worst case is two different pools computed milliseconds apart, and then the first writer wins, exactly like today's concurrent first views. No streak or status is touched by `open`. 404 handling is by exact error text (`Day not found`) so a route-missing 404 from an older Java build is treated as unavailable, not as "no day".

### Java shape
Package `com.denotes.api.dailypractice`:
- `DailyPracticeController` (`/api/v1/daily-practice`), `DailyPracticeService`, `DailyPracticeRepository` (interface) + `MongoDailyPracticeRepository` (raw `Document`, no `_class`), `QuestionPicker` (pure port of `pickDailyQuestion`), `IstDays` (`dayKey(Instant)`, `addDays`, `isDayKey`), `Streaks` (`next(prev, day)`), `JsWhitespace` (JS `\s`/`trim` equivalent), DTO/request records.
- Reuses `common/Ids.oid` and `Ids.iso`, `ApiException`, `SecurityConfig`, `MongoConfig`.
- First-view reads in `open` (day, streak first; on a miss CV titles, topic titles, latest role) run concurrently (`CompletableFuture` on a small bounded executor or virtual threads) to keep the latency win of perf-daily-practice; results are joined before picking. A failure in any read fails the request (Next then falls back).
- Cross-slice read, noted: the role comes from `interviewSessions` (projection `{role:1}`, filter `{userId}`, sort `createdAt:-1`, limit 1, `role || null`), and titles from `topics` (CV: `{userId, source:"cv"}` with `cvKey` a non-empty string, sort `_id` asc, projection `{title,cvKey}`; own: `{userId}`, projection `{title}`, missing title -> `""`). Read-only, always `userId`-scoped, both covered by existing `APP_INDEXES`. No write to those collections.
- Port rules for `QuestionPicker` (each pinned by a vector): clean = `String(t ?? "")` -> JS-whitespace collapse (`[\t\n\v\f\r    -     　﻿]+` -> single space) -> JS trim (same set) -> `substring(0, min(120, length))` -> drop empty -> `LinkedHashSet` dedupe -> sort by `String.compareTo` (UTF-16 order). Pool order: cleaned CV, else cleaned topics, else cleaned `rolePool(role)`. `rolePool`: role trimmed with the JS set, empty -> `"Software Engineer"`, first matching pattern wins in the order front-end, back-end, data, devops, else general; patterns compiled with `CASE_INSENSITIVE` only and `\b` replaced by an ASCII word-boundary (`(?<![A-Za-z0-9_])`/`(?![A-Za-z0-9_])` lookarounds) so Java 21 semantics cannot diverge. Hash = `MessageDigest("SHA-256")` over UTF-8 of `userId + ":" + day`; `topicIdx = u32(bytes[0..3]) % pool.size`, `templateIdx = u32(bytes[4..7]) % 6` with `u32` as `long` masked `0xFFFFFFFFL`. Question = JS `String.prototype.replace("{topic}", topic)` emulation: because the pattern is a string, expand `$$`->`$`, `$&`->`{topic}`, `` $` ``->text before the placeholder, `$'`->text after it, everything else (including `$1`, `$<`) literal. The six templates are copied verbatim and a vector asserts the template list so a template edit in Next without Java fails a test.
- `Streaks.next` ports `nextStreak` exactly (`addDays(day,-1)` via `LocalDate`); ints.
- `MongoDailyPracticeRepository` methods (all take `ObjectId userId`): `findDay`, `assignDay` (single `findOneAndUpdate` with `FindOneAndUpdateOptions().upsert(true).returnDocument(AFTER)`; catches `MongoCommandException` with code 11000 and `MongoWriteException` with `ErrorCategory.DUPLICATE_KEY`, then `findDay`; still empty -> 500 `Failed to assign daily practice`), `findStreak` (`_id` = userId), `completeDay` (filter `{userId, day, status:"assigned"}`, returns doc or empty), `upsertStreak`.
- `complete` flow: validate -> `completeDay`; empty -> `won:false` and return current day (404 `Day not found` if none) with the current streak; present -> read streak, `Streaks.next`, `upsertStreak`, return `won:true`.

### Next shape
- `lib/javaApi/config.ts`: `JavaSlice` gains `"dailyPractice"`, `SWITCH_ENV.dailyPractice = "JAVA_API_DAILY_PRACTICE"`, `warned.dailyPractice`, `isJavaDailyPracticeEnabled()`. `client.ts` unchanged apart from the type widening.
- `lib/javaApi/dailyPracticeClient.ts`: `javaOpenDay(userId, day)`, `javaGetDay(userId, day)`, `javaCompleteDay(userId, day, {answer, score, feedback})`; maps JSON to `{doc: Pick<PracticeDayDoc,...>, streak: StreakState | null, won?}`. Only the fields `toView` uses are returned (no `answer`).
- `app/daily-practice-actions.ts`: each of the two actions gets a small branch helper (`loadViaJava` / `completeViaJava`) so the existing Mongo code is not edited; the Mongo path remains the fallback. In Java mode a memoised `ensureAppIndexes` call (best-effort) happens before the first Java call (see Indexes).
- `getLatestSessionRole`, `enforceAiUse`, `scorePracticeAnswer`, `trackEvent`, error mapping unchanged.

### Indexes
Java creates none (same as earlier slices), but the unique `{userId, day}` index on `dailyPractice` is what turns concurrent first views into a duplicate-key race instead of two documents. In Mongo mode `getDb()` runs `ensureAppIndexes` on every store call; in Java mode Next would otherwise never run it from this path. So the Java branch calls `ensureAppIndexes(db)` once per process (memoised, never rejects) before its first Java call, via a tiny helper in `lib/dailyPractice/store.ts` (`ensureDailyPracticeIndexes`). If index creation fails the request still proceeds (as in Mongo mode today). The home page's other sections also call it, so this is belt and braces.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/javaApi/config.ts` | modify | third slice, `isJavaDailyPracticeEnabled()` |
| `lib/javaApi/dailyPracticeClient.ts` | add | three wrappers + mapping |
| `lib/javaApi/__tests__/config.test.ts` | modify | daily-practice switch, independence |
| `lib/javaApi/__tests__/client.test.ts` | modify | slice option |
| `lib/javaApi/__tests__/dailyPracticeClient.test.ts` | add | wrappers, 404 text handling |
| `lib/dailyPractice/store.ts` | modify | add `ensureDailyPracticeIndexes` only; existing functions untouched |
| `app/daily-practice-actions.ts` | modify | Java branches in `getTodayPractice` and `submitDailyPractice` |
| `app/__tests__/daily-practice-actions.java.test.ts` | add | routing, parity, fallback policy, side effects, home section |
| `lib/dailyPractice/__tests__/vectors.test.ts` | add | Jest side of shared vectors |
| `backend/src/test/resources/vectors/daily-practice.json` | add | shared vectors (generated once from the TS implementation, then committed) |
| `backend/src/main/java/com/denotes/api/dailypractice/*` | add | see Java shape |
| `backend/src/test/java/com/denotes/api/dailypractice/{DailyPracticeControllerTest,MongoDailyPracticeRepositoryTest,QuestionPickerVectorsTest,StreaksAndDaysVectorsTest}.java` | add | MockMvc + Mockito on `MongoCollection` + vectors |
| `backend/src/test/java/com/denotes/api/security/JwtSecurityTest.java` | modify | add the new routes to the 401 matrix if it enumerates routes |
| `backend/README.md` | modify | API contract |
| `FEATURE_FLAGS.md`, `QUICK_START.md`, `.claude/skills/denotes-project/SKILL.md` | modify | env var name, behaviour, deploy order |
| `specs/changes/java-daily-practice-slice/*` | add | this spec |

Not changed: `infra/`, `render.yaml`, `tsconfig.json`, `jest.config.ts`, `.vercelignore`, `lib/dailyPractice/{questions,istDay,streak,scorer}.ts` (Jest imports them, the vector test reads the JSON), `app/home-actions.ts`, all components, cron, unsubscribe route.

## Data Model
None. Same collections, no migration, no new indexes, both runtimes read and write the same documents concurrently.
- `dailyPractice`: `{userId: ObjectId, day: string, topic: string, question: string, status: "assigned"|"completed", createdAt: Date, answer?: string, score?: int32, feedback?: string, completedAt?: Date}`; unique index `{userId:1, day:1}`.
- `dailyPracticeStreaks`: `{_id: ObjectId(userId), current: int32, best: int32, lastDay: string, updatedAt: Date}`; index `{lastDay:1}` (used by the cron, Next).
- Read-only from Java: `topics` (`title`, `source`, `cvKey`), `interviewSessions` (`role`).

## Server Actions / API
Java (bearer token on all; `userId` = `sub`; filters always include the user):

| Route | Auth required | Input | Output |
| ----- | ------------- | ----- | ------ |
| `POST /api/v1/daily-practice/days/{day}/open` | Yes | path `day` | 200 `{day:{day,topic,question,status,score?,feedback?}, streak:{current,best,lastDay}\|null}`; 400 `{error:"Invalid day"}` |
| `GET /api/v1/daily-practice/days/{day}` | Yes | path `day` | 200 same body; 404 `{error:"Day not found"}`; 400 invalid day |
| `POST /api/v1/daily-practice/days/{day}/complete` | Yes | `{answer, score, feedback}` | 200 `{day, streak, won}`; 404 `{error:"Day not found"}`; 400 `{error:"Invalid answer"\|"Invalid score"\|"Invalid feedback"\|"Invalid day"}` |

Invalid or missing token: 401, empty body (existing). `score` and `feedback` are only present on completed days; `answer` is never returned.

Next server actions (unchanged signatures and results):

| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getTodayPractice()` | Yes (session) + `dailyPractice.enabled` | none | `DailyPracticeView \| null` |
| `submitDailyPractice(answer)` | Yes (session) + flag | string | `SubmitDailyPracticeResult` |
| `getPracticeReminderPref` / `setPracticeReminderPref` | unchanged | unchanged | unchanged (not moved) |

## UI
None. `DailyPracticeCard`, `SignedInHome`, `useHomeData`, `app/profile/PracticeReminderToggle.tsx` untouched. The `dailyPractice` section of `getHomeDashboard` works in both modes because it calls `getTodayPractice`, which branches internally. `dailyPractice.voice` is client-only and unaffected.

## Feature Flag / Env
- New, Next.js server-only (Vercel): `JAVA_API_DAILY_PRACTICE` (`"true"` enables; off by default). Reuses `JAVA_API_URL`, `JAVA_API_SECRET`, `JAVA_API_TIMEOUT_MS`. Not `NEXT_PUBLIC_`, not in `lib/featureFlags.ts` (same documented deviation from skill convention 2). The existing `NEXT_PUBLIC_FF_DAILY_PRACTICE*` flags keep working and are checked in Next first.
- Java service: no new env vars.
- Rollout: deploy the Java build with `/api/v1/daily-practice` first, then set `JAVA_API_DAILY_PRACTICE=true` and redeploy Next. Rollback: unset and redeploy. If Next is switched on before Java is updated, reads and `open` fall back to Mongo (route-missing 404 is treated as unavailable) but `complete` fails with the generic error and nothing is saved; so deploy order matters. Timeout: scoring happens before the write, so `JAVA_API_TIMEOUT_MS` (default 5000) only covers the data calls; no change needed.
- Operational note: the first-view `open` call does up to four Mongo reads and one upsert inside Java; with Render in Singapore and Atlas region unknown, the owner should check latency before enabling (the earlier perf-daily-practice win was parallel reads; the Java side keeps them parallel).
