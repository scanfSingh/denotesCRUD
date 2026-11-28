# Design: home-interview-progress-widget

## Approach
Add a client component `InterviewProgressWidget` rendered by `app/page.tsx` for authenticated users only, gated by `interview.enabled && interview.homeProgress`. On mount it calls `getMyInterviewProgress()` (if `progressTracking`) and `getMyLearningPlan()` (if `learningPlan`) in parallel using `Promise.allSettled`, so a failure in one source does not hide the other. Pure derivation (sessions completed, latest/average score, weakest topics, plan done count) lives in a new `lib/interview/homeSummary.ts` so it is unit-testable without React.

The sparkline `TrendChart` is extracted from `ProgressPanel.tsx` into `app/mock-interview/TrendChart.tsx` and imported by both. Deep links use a `tab` query param: `app/mock-interview/page.tsx` reads `window.location.search` once in a mount effect (avoids needing a Suspense boundary for `useSearchParams`) and sets `activeTab` only if the value is `progress`/`learningPlan` and the matching flag is on. The widget is placed in the centre column of the signed-in home layout above the shared-topics feed (below the RAG stage), full width of that column; on small screens it follows the natural order.

States: loading (skeleton, `aria-busy="true"`), error (both sources failed or action rejected: `role="alert"` + Retry), empty (no completed sessions and no answer data: CTA to /mock-interview), populated. Partial failure shows the successful section plus a small inline notice for the failed one.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/featureFlags.ts | modify | Add `interview.homeProgress` (`NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS !== "false"`) |
| lib/interview/homeSummary.ts | create | Pure `buildHomeSummary(progress, plan)` helper |
| lib/interview/__tests__/homeSummary.test.ts | create | Unit tests for the helper |
| app/mock-interview/TrendChart.tsx | create | Extracted sparkline (same markup as today) |
| app/mock-interview/ProgressPanel.tsx | modify | Import shared `TrendChart`, remove the local copy |
| app/mock-interview/page.tsx | modify | Read `?tab=` on mount to set initial tab (flag-aware) |
| app/components/InterviewProgressWidget.tsx | create | Client widget with loading/empty/error/populated states |
| app/components/__tests__/InterviewProgressWidget.test.tsx | create | Component tests |
| app/page.tsx | modify | Render widget for `status === "authenticated"` when flags on |
| app/__tests__/home-page.test.tsx | modify | Add cases for widget gating and guest unaffected |
| app/mock-interview/__tests__/page.deeplink.test.tsx | create | `?tab=` handling tests |
| FEATURE_FLAGS.md | modify | Document new flag |
| MOCK_INTERVIEW_SETUP.md | modify | Mention home widget and deep links |
| app/__tests__/progress-docs.test.ts | modify (if it asserts flag docs) | Extend to cover the new flag docs |

## Data Model
None. Reads existing `interviewAnswerScores`, completed sessions and `interviewInsights` through the existing actions.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getMyInterviewProgress` (existing, app/interview-progress-actions.ts) | Yes (`getCurrentUserId`) | none | `ProgressView` |
| `getMyLearningPlan` (existing, app/interview-learning-plan-actions.ts) | Yes | none | `MyLearningPlan` |

No new actions. `logError` is already used in both; the widget's client-side catch only sets UI state (no server path added). If a thin combined action is introduced during implementation it must use `logError` and `getCurrentUserId`.

`buildHomeSummary` output (types in the same file): `{ sessionsCompleted: number; latestScore: number | null; averageScore: number | null; trendScores: number[]; weakestTopics: TopicStat[] (max 3, ascending averageScore); suggestions: Suggestion[] (max 3); plan: { done: number; total: number; stale: boolean } | null; isEmpty: boolean }`. `sessionsCompleted = max(trend.length, plan.completedSessionCount)`; average is the mean of trend scores rounded to 1 decimal; `isEmpty` is true when sessionsCompleted is 0 and no answer data.

## UI
- `InterviewProgressWidget` (client; needs state/effects): `<section aria-labelledby>` card matching existing home card styling (`rounded-2xl border border-white/[0.08] bg-white/[0.03]`), headed "Interview progress". Stat row (Sessions, Latest, Average), `TrendChart`, "Weakest topics" list with bars, "Revise next" list (link to `/topics/...` matched topic only if the existing ProgressPanel pattern does so; mirror its link target), "Learning plan: x of y done" with a `role="progressbar"` bar, and footer links "View progress" and "Open learning plan" (each hidden when its flag is off).
- Props: none; flags from `useFeatureFlags()`, with missing keys treated as off (`Boolean(flags.interview.homeProgress)`).
- `app/page.tsx` stays a client component; widget rendered only in the authenticated branch so guests never trigger fetches.
- `app/mock-interview/page.tsx`: mount effect parses `new URLSearchParams(window.location.search).get("tab")`.

## Feature Flag / Env
- New flag `interview.homeProgress`, env `NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS` (default on; `"false"` disables). Appears automatically in the admin dashboard via `listToggleableFlags()`. Requires `interview.enabled`; sections additionally depend on `interview.progressTracking` / `interview.learningPlan`. Document in FEATURE_FLAGS.md and MOCK_INTERVIEW_SETUP.md. No other env vars.
- Note: the server actions check the static env flags, while the client uses DB-backed flags; the widget gates calls on the client flags and tolerates empty results from the actions.
