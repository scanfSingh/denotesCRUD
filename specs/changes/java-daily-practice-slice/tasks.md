# Tasks: java-daily-practice-slice

## Implementation Checklist
Vectors and types first (they define "identical"), then Java, then Next, then docs.

### Shared vectors
- [ ] Write a one-off Node script (kept in the scratchpad, not committed) that runs `pickDailyQuestion`, `istDayKey`, `addIstDays`, `nextStreak`, `rolePool` and `QUESTION_TEMPLATES` over the input cases listed in test.md and writes `backend/src/test/resources/vectors/daily-practice.json` with inputs and expected outputs.
- [ ] Add `lib/dailyPractice/__tests__/vectors.test.ts`: reads the JSON (`fs`, path from `process.cwd()`) and asserts the TS implementation reproduces every vector (so the file cannot drift from Next).

### Java: pure logic
- [ ] Add `dailypractice/JsWhitespace.java`: JS `\s` class, `collapse`, `trim`.
- [ ] Add `dailypractice/IstDays.java`: `dayKey(Instant)`, `addDays`, `isDayKey`, `within(day, now, 2)`.
- [ ] Add `dailypractice/Streaks.java`: `StreakState` record and `next(prev, day)`.
- [ ] Add `dailypractice/QuestionPicker.java`: templates, role pools, clean/sort/dedupe, sha256 index math, JS `replace` emulation, `pick(PickInput)`.
- [ ] Add `QuestionPickerVectorsTest` and `StreaksAndDaysVectorsTest` loading the shared JSON.

### Java: data and API
- [ ] Add `DailyPracticeRepository` interface (`findDay`, `assignDay`, `findStreak`, `completeDay`, `upsertStreak`, `cvTopicTitles`, `topicTitles`, `latestRole`; all take `ObjectId userId`).
- [ ] Add `MongoDailyPracticeRepository` (raw `Document`, int32 numbers, BSON dates, duplicate-key handling for command and write exceptions).
- [ ] Add `MongoDailyPracticeRepositoryTest` (Mockito on `MongoCollection`): filters carry `userId`, `$setOnInsert` only, dup-key fallback (both exception types), complete filter has `status:"assigned"`, streak upsert shape, no `_class`.
- [ ] Add request/response records and `DailyPracticeService` (`open`, `getDay`, `complete`, validation, parallel first-view reads, winner-only streak update).
- [ ] Add `DailyPracticeController` at `/api/v1/daily-practice` and map errors through `ApiExceptionHandler`.
- [ ] Add `DailyPracticeControllerTest` (`ApiTestBase`, `TestTokens`): auth 401s, other-user isolation, 400/404 bodies, `won` true/false, same completion twice writes the streak once, answer not logged.
- [ ] Add the three routes to the matrix in `JwtSecurityTest` if it enumerates routes.

### Next: config and client
- [ ] Extend `lib/javaApi/config.ts` (`JavaSlice`, switch map, warn-once, `isJavaDailyPracticeEnabled`) and update `config.test.ts` and `client.test.ts`.
- [ ] Add `lib/javaApi/dailyPracticeClient.ts` (`javaOpenDay`, `javaGetDay`, `javaCompleteDay`, JSON mapping, exact-text 404 handling) and `__tests__/dailyPracticeClient.test.ts`.
- [ ] Add `ensureDailyPracticeIndexes()` to `lib/dailyPractice/store.ts`.

### Next: actions
- [ ] Branch `getTodayPractice` on `isJavaDailyPracticeEnabled()` (open via Java with Mongo fallback; view built by existing `toView`).
- [ ] Branch the data steps of `submitDailyPractice` (getDay via Java with fallback; complete via Java with no fallback once sent; `trackEvent` and error mapping unchanged).
- [ ] Add `app/__tests__/daily-practice-actions.java.test.ts` (routing, fallback, side effects, home dashboard section in both modes).

### Docs
- [ ] `backend/README.md`: daily-practice API contract and the shared vector file rule (change both sides together).
- [ ] `FEATURE_FLAGS.md` ("Server-only backend switches"), `QUICK_START.md`, `.claude/skills/denotes-project/SKILL.md`: add `JAVA_API_DAILY_PRACTICE` (name only), deploy order, what stays in Next.

### Verify
- [ ] `./gradlew test` in `backend/`, then `npm test`, `npx tsc --noEmit`, `npm run build`.

## Notes
- Do not edit `lib/dailyPractice/questions.ts`, `streak.ts` or `istDay.ts`: the point is that Java conforms to them. If a vector shows a Java port cannot match a JS quirk, record it in the PR and ask, do not "fix" Next.
- `app/daily-practice-actions.ts` is a "use server" file: keep only async function exports; helpers go in `lib/javaApi/` or are non-exported only if they are not functions exported from the module (non-exported helpers are fine).
- The shared JSON must be loaded by Jest from the repo path; `backend/` stays excluded from the Next build, Jest roots and Vercel, so reading it with `fs` inside a test is fine but must not be imported by app code.
- Jest tests must mock `global.fetch`, `@/lib/mongodb`, `@/lib/auth`, the AI generator and `@/lib/analytics/events`.
