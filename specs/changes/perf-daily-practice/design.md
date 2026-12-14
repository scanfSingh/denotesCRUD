# Design: perf-daily-practice

## Approach
Extend the existing aggregate with three new sections, `dailyPractice`, `interviewProgress` and `learningPlan`, using the same `section()` wrapper and request-flag pattern. Each calls the original action (`getTodayPractice`, `getMyInterviewProgress`, `getMyLearningPlan`) as a plain async function, so auth (`getCurrentUserId()`) and static env-flag checks stay inside the loaders; nothing new trusts the client request. Both interview sections need `getMyInterviewProgress`; the aggregator creates one shared promise (lazily, only if `interview` or `interviewProgress` is requested) and derives the existing `interview` trend (`.trend`) and the new full `ProgressView` from it, so it runs once. A rejected shared promise errors both dependent sections (they are the same loader), still isolated from everything else.

`useHomeData` gains three `useSection` entries (`dailyPractice`, `interviewProgress`, `learningPlan`) whose fetchers are the original actions, so `reload()` hits only that action. Its single effect adds the three request flags and fans them out, including the whole-call-failure branch. It also exposes `setDailyPractice` so a submit can update the card.

`DailyPracticeCard` and `InterviewProgressWidget` get an optional data prop. With the prop they skip their mount fetch and render from it; without it they self-load exactly as today (keeps standalone use and existing tests). Card: `source: { status, data: DailyPracticeView | null, setData }`; idle or error or null data renders nothing (matches current hide-on-failure), loading shows the existing loading text, `submitDailyPractice` success calls `setData(result.view)`. Widget: `sources: { progress: Source<ProgressView | null>, plan: Source<MyLearningPlan | null> }`; it maps them to the existing `progress/plan/progressFailed/planFailed/status` logic (all requested sources errored -> `error`; loading while any requested source loads; idle counts as not requested). Retry calls `reload()` on the errored sources only, via the original actions. `SignedInHome` passes the sources and sets request flags: `dailyPractice = flags.dailyPractice.enabled`, `interviewProgress = showWidget && interview.progressTracking`, `learningPlan = showWidget && interview.learningPlan`.

Server-side waste in the daily practice path (all safe, no behaviour change):
1. `getTodayPractice`: run `getPracticeDay` and `getStreakDoc` concurrently (`Promise.all`), then build the view from both; `toView` takes the streak doc as an argument. On the miss path the streak read is still needed after assignment only if the day doc was just created, so reuse the already-fetched streak.
2. First-view path: replace `getTopics()` with a titles-only query `listTopicTitles(userId)` (projection `{ title: 1 }`, same `userId` scope) in `lib/dailyPractice/store.ts`; this drops full topic content from the wire and the in-memory map. `pickDailyQuestion` sorts and dedupes titles, so order does not matter. Replace `latestRole` with a `getLatestSessionRole(userId)` helper in `lib/interview/store.ts` (projection `{ role: 1 }`, `sort createdAt -1`, `limit 1`).
3. `assignPracticeDay`: use a single `findOneAndUpdate({ userId, day }, { $setOnInsert }, { upsert: true, returnDocument: "after" })` instead of upsert plus a second `findOne`. On a duplicate-key error (concurrent first views) fall back to `findOne`.
4. Add `{ collection: "interviewSessions", keys: { userId: 1, createdAt: -1 } }` to `APP_INDEXES` (backs `listInterviewSessions` and the new role helper; the other `interviewSessions` queries filter by `userId` first too).
No LLM is involved in question selection (deterministic pick), so nothing to move off the request path. The assignment write on first view stays: it fixes the day's question and is idempotent.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `types/homeDashboard.ts` | modify | request: `dailyPractice`, `interviewProgress`, `learningPlan`; result: `dailyPractice: SectionResult<DailyPracticeView \| null>`, `interviewProgress: SectionResult<ProgressView>`, `learningPlan: SectionResult<MyLearningPlan>` |
| `app/home-actions.ts` | modify | new sections, shared progress promise; only async exports |
| `app/components/home/useHomeData.ts` | modify | three new sections, request flags, `setDailyPractice`; per-section reload via original actions |
| `app/components/home/DailyPracticeCard.tsx` | modify | optional `source` prop; self-load fallback kept |
| `app/components/InterviewProgressWidget.tsx` | modify | optional `sources` prop; self-load fallback kept |
| `app/components/home/SignedInHome.tsx` | modify | pass flags/sources |
| `app/daily-practice-actions.ts` | modify | parallel day+streak, titles-only topics, role helper |
| `lib/dailyPractice/store.ts` | modify | `listTopicTitles`, single-roundtrip `assignPracticeDay` |
| `lib/interview/store.ts` | modify | `getLatestSessionRole` |
| `lib/db/indexes.ts` | modify | add `interviewSessions` index |
| `app/__tests__/home-actions.test.ts` | modify | new sections |
| `app/components/home/__tests__/useHomeData.test.ts`, `useHomeData.readiness.test.ts`, `SignedInHome.jobready.test.tsx`, `DailyPracticeCard.test.tsx`, `app/__tests__/home-page.test.tsx`, `app/components/__tests__/InterviewProgressWidget.test.tsx` | modify | mocks/requests updated; assertions not weakened |
| `app/__tests__/daily-practice-actions.test.ts`, `lib/db/__tests__/indexes.test.ts` | modify | new helpers and index |
| `specs/changes/perf-home-load/*` | none | historical record, not edited |

## Data Model
No new collections or fields. One new index on `interviewSessions` `{ userId: 1, createdAt: -1 }` created best-effort by `ensureAppIndexes`.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getHomeDashboard` (extended) | Yes, inside each loader via `getCurrentUserId()`; signed-out gives null/empty | adds booleans `dailyPractice`, `interviewProgress`, `learningPlan` | adds `dailyPractice`, `interviewProgress`, `learningPlan` section results |
| `getTodayPractice`, `getMyInterviewProgress`, `getMyLearningPlan` | unchanged | unchanged | unchanged (used for reload and standalone fallback) |
| `submitDailyPractice` | unchanged | unchanged | unchanged |

Constraint: `app/home-actions.ts` is a "use server" file, so keep only async function exports.

## UI
Both components remain client components. No markup, copy, or class changes. They gain optional props described above; with no props they behave as today. Visible loading skeleton/text remain until the dashboard returns.

## Feature Flag / Env
None added. Existing flags used: `dailyPractice.enabled`, `interview.enabled`, `interview.homeProgress`, `interview.progressTracking`, `interview.learningPlan`. No env vars.

## Decisions Log
- Reverses the perf-home-load decision to leave daily practice out: the call can write, but the write is idempotent and server-side only, so doing it in the aggregate is safe; the card keeps hide-on-null UX.
- Props with self-load fallback instead of removing the components' own fetch, to keep standalone use and tests valid.
- `getTopics()` replaced only inside the daily practice first-view path; other callers untouched.
