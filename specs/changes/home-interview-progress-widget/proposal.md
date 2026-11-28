# Proposal: home-interview-progress-widget

## Problem Statement
Interview progress (score trend, per-topic breakdown, revise-next suggestions, learning-plan completion) is only visible after navigating to /mock-interview and opening the Progress or Learning Plan tab. Signed-in users landing on the home page get no sense of how their interview practice is going. Surface all progress metrics on the home page, with links into the relevant tabs.

## Goals
- Add a signed-in "Interview progress" widget on the home page showing: sessions completed, latest and average score, score trend sparkline, per-topic breakdown (weakest topics first), revise-next suggestions, and learning-plan completion ("x of y done").
- Deep-link into the Progress and Learning Plan tabs of /mock-interview.
- Reuse existing actions (`getMyInterviewProgress`, `getMyLearningPlan`) and extract the existing trend chart into a shared component rather than duplicating it.
- Handle loading, empty (no interviews, CTA to start one) and error states.
- Respect `interview.enabled`, `interview.progressTracking`, `interview.learningPlan`; add a new flag `interview.homeProgress`.
- Guests are unaffected.

## Non-Goals
- No new Mongo collections, aggregation logic or server actions that duplicate existing ones.
- No AI revision tips on the home page (stay on the Progress tab); no marking plan items done from home.
- No redesign of the home layout beyond adding the widget.
- No changes to the Progress/Learning Plan tab behaviour apart from the extracted chart and reading the `tab` query param.

## Acceptance Criteria
- [ ] Guests (unauthenticated) see no interview progress widget and no progress/plan server action is called.
- [ ] A signed-in user does not see the widget when `interview.enabled` is off or the new `interview.homeProgress` flag is off.
- [ ] While data loads, the widget shows an accessible skeleton/loading state (`aria-busy`), not the empty state.
- [ ] A signed-in user with no completed interviews sees an empty state and a "Start a mock interview" link to `/mock-interview`.
- [ ] With data and `interview.progressTracking` on, the widget shows sessions completed, latest score (x/10), average score (x/10), and a trend sparkline (when 2+ scored sessions) using the same shared chart component as the Progress tab.
- [ ] The widget lists the weakest topics (up to 3, lowest average first) with average score and answer count, and up to 3 "Revise next" suggestions (linking to the matched user topic when one exists).
- [ ] With `interview.learningPlan` on and a plan present, the widget shows "x of y done" for plan items plus a progress bar; with no plan it shows a prompt linking to the Learning Plan tab.
- [ ] With `interview.progressTracking` off, topic/trend/suggestion sections are hidden and `getMyInterviewProgress` is not called; with `interview.learningPlan` off, the plan section is hidden and `getMyLearningPlan` is not called. Sessions-completed falls back to the plan's `completedSessionCount` when only the plan is available.
- [ ] If a data action rejects, the widget shows an inline error (`role="alert"`) with a Retry button, and the rest of the home page still renders. If only one of the two sources fails, the other section still renders.
- [ ] The widget links "View progress" to `/mock-interview?tab=progress` and "Open learning plan" to `/mock-interview?tab=learningPlan`; each link only appears if its tab's flag is on.
- [ ] Visiting `/mock-interview?tab=progress` or `?tab=learningPlan` opens that tab on load; an unknown tab, or a tab whose flag is off, falls back to the Interview tab.
- [ ] The Progress tab still renders its trend chart via the extracted shared component (no visual/behaviour change; existing ProgressPanel tests pass).
- [ ] `interview.homeProgress` is defined in `lib/featureFlags.ts` (default on, env `NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS`), appears in the admin toggleable list, and is documented in FEATURE_FLAGS.md and MOCK_INTERVIEW_SETUP.md.
- [ ] Any new server error path uses `logError`.

## Background
- `app/page.tsx` is a client component using `useSession`, `useFeatureFlags()` and a 3-column signed-in layout (quick actions | assistant + shared feed | overview). Guests get feature cards and a CTA band. The existing home test is `app/__tests__/home-page.test.tsx` and mocks `useFeatureFlags` returning only `ragChat` and `interview.enabled`, so the widget must tolerate missing flag keys (treat as off).
- `getMyInterviewProgress()` (app/interview-progress-actions.ts) returns `ProgressView { trend, topics, suggestions, hasAnswerData }`, returning `EMPTY_PROGRESS` on any error or when `progressTracking` is off (server-side static env flag). `trend` has one point per completed scored session.
- `getMyLearningPlan()` (app/interview-learning-plan-actions.ts) returns `{ plan, completedSessionCount, stale }`; plan items carry `done: boolean`. Returns an empty plan when the flag is off.
- The sparkline is a private `TrendChart` inside `app/mock-interview/ProgressPanel.tsx`.
- `app/mock-interview/page.tsx` holds `activeTab` in state defaulting to "interview" and shows the Progress/Learning Plan tabs only when their flags are on; it has no URL-based tab selection today.
- Because the actions swallow errors into empty results, a genuine "error" is mostly a rejected call (network/server action failure); the widget treats rejection as the error state.
