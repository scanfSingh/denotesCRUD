# Tasks: perf-daily-practice

## Implementation Checklist
- [x] `types/homeDashboard.ts`: add `dailyPractice`, `interviewProgress`, `learningPlan` to `HomeDashboardRequest` and the matching `SectionResult` fields to `HomeDashboardResult` (import `DailyPracticeView`, `ProgressView`, `MyLearningPlan` as types).
- [x] `lib/db/indexes.ts`: add `interviewSessions` `{ userId: 1, createdAt: -1 }`; update `lib/db/__tests__/indexes.test.ts` if it pins the list.
- [x] `lib/interview/store.ts`: add `getLatestSessionRole(userId)` (projection `{ role: 1 }`, sort `createdAt: -1`, limit 1, returns `string | null`).
- [x] `lib/dailyPractice/store.ts`: add `listTopicTitles(userId)` (projection `{ title: 1 }`, scoped by userId).
- [x] `lib/dailyPractice/store.ts`: make `assignPracticeDay` a single `findOneAndUpdate` upsert with `$setOnInsert` and `returnDocument: "after"`; on duplicate-key (11000) fall back to `findOne`.
- [x] `app/daily-practice-actions.ts`: fetch day doc and streak doc concurrently; pass the streak into `toView`; use `listTopicTitles` and `getLatestSessionRole` on the first-view path (drop `getTopics`/`listInterviewSessions` imports if unused). `submitDailyPractice` keeps working (check its use of `toView`).
- [x] `app/home-actions.ts`: add the three sections; share one `getMyInterviewProgress` promise between `interview` (trend) and `interviewProgress`; handle the unhandled-rejection case like `jobReadyLoad`.
- [x] `app/components/home/useHomeData.ts`: add the three `useSection`s with original actions as fetchers, extend the request, fan-out, and transport-failure branches, dependency array; return `dailyPractice`, `setDailyPractice`, `interviewProgress`, `learningPlan`.
- [x] `app/components/home/DailyPracticeCard.tsx`: optional `source` prop; skip mount fetch when provided; submit updates via `source.setData`.
- [x] `app/components/InterviewProgressWidget.tsx`: optional `sources` prop; derive status/progress/plan/failed flags from it; Retry reloads errored sources; keep self-load when absent.
- [x] `app/components/home/SignedInHome.tsx`: compute request flags and pass `source`/`sources` to both components.
- [x] Update existing tests whose mocks or requests changed (see Impacted Files); add new tests per `test.md`.
- [x] `npx tsc --noEmit`, `npm test`, `npm run build`.

## Notes
- Order: types, index and stores, daily-practice action, aggregator, hook, components, SignedInHome, tests.
- No docs/flag changes needed (no new flag or env var); no `FEATURE_FLAGS.md` edit.
- Keep `app/home-actions.ts` exporting only async functions.
- Do not change the response shapes of the original actions.
- `pickDailyQuestion` sorts titles, so replacing `getTopics()` with titles-only does not change the picked question; add a test proving same output.
