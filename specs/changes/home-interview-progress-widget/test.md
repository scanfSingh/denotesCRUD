# Test Plan: home-interview-progress-widget

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Guests see no widget, no actions called | Unauthenticated render has no "Interview progress" heading; both actions not called | app/__tests__/home-page.test.tsx | next-auth/react, @/app/actions, FeatureFlagsProvider, both progress/plan actions |
| 2 | Hidden when `interview.enabled` or `homeProgress` off | Authenticated render with either flag off omits the widget and makes no calls | app/__tests__/home-page.test.tsx | same as above |
| 3 | Loading state | Pending actions render `aria-busy` skeleton, no empty-state text | app/components/__tests__/InterviewProgressWidget.test.tsx | progress + plan actions (unresolved promises), useFeatureFlags |
| 4 | Empty state with CTA | Empty progress and plan show empty message and link "Start a mock interview" to /mock-interview | app/components/__tests__/InterviewProgressWidget.test.tsx | actions, useFeatureFlags |
| 5 | Stats + sparkline | Sessions, latest x/10, average x/10 shown; chart `role="img"` present with 2+ points, absent with 1 | app/components/__tests__/InterviewProgressWidget.test.tsx | actions, useFeatureFlags |
| 6 | Weakest topics + revise next | Max 3 each, lowest average first; matched topic rendered as link | app/components/__tests__/InterviewProgressWidget.test.tsx; lib/interview/__tests__/homeSummary.test.ts | actions |
| 7 | Learning plan "x of y done" | Shows "2 of 5 done" and progressbar with `aria-valuenow`; no plan shows prompt linking to learningPlan tab | app/components/__tests__/InterviewProgressWidget.test.tsx; lib/interview/__tests__/homeSummary.test.ts | actions |
| 8 | Flags off hide sections / skip calls | `progressTracking` off: progress action not called, topic sections hidden; `learningPlan` off: plan action not called; sessions fall back to `completedSessionCount` | app/components/__tests__/InterviewProgressWidget.test.tsx | actions, useFeatureFlags |
| 9 | Error state, retry, partial failure | Rejection shows `role="alert"` and Retry re-calls actions; one rejected + one resolved still renders the good section | app/components/__tests__/InterviewProgressWidget.test.tsx | actions |
| 10 | Deep-link hrefs gated by flags | Links point to `/mock-interview?tab=progress` / `?tab=learningPlan`; each absent when its flag off | app/components/__tests__/InterviewProgressWidget.test.tsx | actions, useFeatureFlags |
| 11 | `?tab=` opens tab on load | With `window.history.pushState` set to `?tab=progress`, Progress tab selected; `learningPlan` likewise; unknown or flag-off tab selects Interview | app/mock-interview/__tests__/page.deeplink.test.tsx | same mocks as page.progress.test.tsx |
| 12 | ProgressPanel still renders trend chart | Existing ProgressPanel tests pass; chart `role="img"` named "Score trend" still present | app/mock-interview/__tests__/ProgressPanel.test.tsx | progress actions |
| 13 | Flag defined, default on, listed, documented | `featureFlags.interview.homeProgress` true by default; present in `listToggleableFlags()`; FEATURE_FLAGS.md contains the env var | lib/__tests__/featureFlags.test.ts (create if absent) or app/__tests__/progress-docs.test.ts | fs read |
| 14 | New server error paths use `logError` | No new server code expected; if added, assert `logError` called on failure | app/__tests__/ (matching actions test) | @/lib/logger, @/lib/mongodb, @/lib/auth |

## Notes
- Widget visual layout, spacing, responsive ordering and colour contrast cannot be unit-tested; the reviewer records these as explicit gaps (manual check via `npm run dev`).
- Criterion 14 may be vacuous if no server code is added (design reuses existing actions); the reviewer should record it as not applicable in that case.
- jsdom does not support navigation; set the query string with `window.history.pushState({}, "", "/mock-interview?tab=progress")` in tests.

## Implementation Notes (software-developer)
- Criterion 13 is covered by `lib/__tests__/featureFlags.progress.test.ts` (default on, env off, admin list) and `app/__tests__/progress-docs.test.ts` (docs mention).
- Criterion 12: ProgressPanel tests pass unchanged; the extracted `TrendChart` is exercised via the widget test (`role="img"` "Score trend").
- Criterion 14: vacuous. No server code was added; the widget reuses existing actions that already call `logError`. Recorded as not applicable.
- Justified gap: layout, spacing, responsive order and colour contrast are not unit-testable (manual check via `npm run dev`).
