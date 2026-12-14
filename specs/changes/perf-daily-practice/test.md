# Test Plan: perf-daily-practice

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | One request on mount; no per-section calls | `useHomeData` with all flags calls `getHomeDashboard` once; `getTodayPractice`, `getMyInterviewProgress`, `getMyLearningPlan` not called; new sources become `ready` with data | `app/components/home/__tests__/useHomeData.test.ts` | `@/app/home-actions`, `@/app/daily-practice-actions`, `@/app/interview-progress-actions`, `@/app/interview-learning-plan-actions` |
| 2 | Card renders from dashboard data / idle when flag off | card with `source` ready shows question, streak; with flag off or idle renders nothing and makes no call | `app/components/home/__tests__/DailyPracticeCard.test.tsx` | `FeatureFlagsProvider`, `@/app/daily-practice-actions`, `AudioRecorder` |
| 3 | Widget renders from dashboard data; flag gating | widget with `sources` shows score, plan progressbar, revise chips; requested-only sources considered; `dailyPractice`/`interviewProgress`/`learningPlan` request flags derived correctly in `SignedInHome` | `app/components/__tests__/InterviewProgressWidget.test.tsx`, `app/components/home/__tests__/SignedInHome.jobready.test.tsx` | `FeatureFlagsProvider`, `useHomeData` |
| 4 | Per-section error isolation | in `getHomeDashboard`, a rejecting `getTodayPractice`/`getMyLearningPlan` gives `error` for that section only; others `ready`; card hides on error; widget shows its error text | `app/__tests__/home-actions.test.ts`, card and widget tests | `@/app/actions`, `@/app/daily-practice-actions`, `@/app/interview-*-actions` |
| 5 | Retry/reload via original actions | widget Retry calls only `getMyInterviewProgress`/`getMyLearningPlan` for errored sources; hook `reload()` for daily practice calls `getTodayPractice` only | `InterviewProgressWidget.test.tsx`, `useHomeData.test.ts` | action modules |
| 6 | Submit still completes the card | `submitDailyPractice` success calls `source.setData` and shows the score | `DailyPracticeCard.test.tsx` | `@/app/daily-practice-actions` |
| 7 | Auth/flag enforcement | signed-out dashboard returns null/empty for new sections; flag-off request keeps loader uncalled (idle); each original loader is called (so its own auth check runs) | `app/__tests__/home-actions.test.ts` | loaders mocked |
| 8 | Progress runs once | with `interview` and `interviewProgress` both requested, `getMyInterviewProgress` called once and both sections ready; trend equals `progress.trend` | `app/__tests__/home-actions.test.ts` | loaders mocked |
| 9 | Day and streak concurrent; titles-only topics; role-only session | `getTodayPractice` with deferred mocks calls `getPracticeDay` and `getStreakDoc` before either resolves; first-view calls `listTopicTitles` and `getLatestSessionRole`, not `getTopics`; picked question identical to old behaviour for same titles | `app/__tests__/daily-practice-actions.test.ts` | `@/lib/dailyPractice/store`, `@/lib/interview/store`, `@/lib/jobReady/cvTopicStore`, `./actions` |
| 10 | Store helpers | `listTopicTitles` queries with `userId` filter and `{ title: 1 }` projection; `assignPracticeDay` returns the stored doc in one call and falls back to `findOne` on code 11000; `getLatestSessionRole` uses projection, sort, limit 1 | `lib/dailyPractice/__tests__/store.test.ts` (new), `lib/interview/__tests__/store.role.test.ts` (new) | `@/lib/mongodb`, `@/lib/db/indexes` |
| 11 | interviewSessions index | `APP_INDEXES` contains `{ userId: 1, createdAt: -1 }` for `interviewSessions` and `ensureAppIndexes` creates it | `lib/db/__tests__/indexes.test.ts` | fake Db |
| 12 | Standalone fallback | card and widget without props self-load via original actions (existing tests keep passing unchanged) | existing `DailyPracticeCard.test.tsx`, `InterviewProgressWidget.test.tsx` | as existing |
| 13 | `use server` exports async only | every export of `app/home-actions.ts` is an async function | `app/__tests__/home-actions.test.ts` | none |
| 14 | tsc, full Jest, build | green | reviewer gate | none |

## Notes
- Real latency improvement (one request instead of queued calls, index effect) cannot be unit-tested; tests assert call counts and concurrency. The reviewer records "measured latency" as an explicit gap.
- Index effectiveness in Atlas is not unit-testable; only presence in `APP_INDEXES` is.
- "No user-visible change" is covered by keeping existing component assertions unchanged; pure visual equivalence is not unit-testable.
- Use `getByRole` over `getByTestId` over `getByText`.
