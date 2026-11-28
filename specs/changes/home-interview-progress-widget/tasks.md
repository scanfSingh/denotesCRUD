# Tasks: home-interview-progress-widget

## Implementation Checklist
- [x] Add `interview.homeProgress` flag to `lib/featureFlags.ts` (default on, `NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS`)
- [x] Create `lib/interview/homeSummary.ts` with `buildHomeSummary(progress, planResult)` and its types
- [x] Add `lib/interview/__tests__/homeSummary.test.ts`
- [x] Extract `TrendChart` to `app/mock-interview/TrendChart.tsx`
- [x] Update `app/mock-interview/ProgressPanel.tsx` to import the shared `TrendChart`
- [x] Update `app/mock-interview/page.tsx` to read `?tab=` on mount (flag-aware, falls back to "interview")
- [x] Add `app/mock-interview/__tests__/page.deeplink.test.tsx`
- [x] Create `app/components/InterviewProgressWidget.tsx` (loading skeleton, error + Retry, empty CTA, populated, partial failure, flag gating)
- [x] Add `app/components/__tests__/InterviewProgressWidget.test.tsx`
- [x] Render the widget in the authenticated branch of `app/page.tsx` behind `interview.enabled && interview.homeProgress`
- [x] Extend `app/__tests__/home-page.test.tsx` (widget shown/hidden by flags, guest unaffected)
- [x] Document the flag in `FEATURE_FLAGS.md` and the widget/deep links in `MOCK_INTERVIEW_SETUP.md`; update `app/__tests__/progress-docs.test.ts` if it checks docs

## Notes
- Do the TrendChart extraction before the widget; run existing ProgressPanel tests to confirm no regression.
- The existing home test mocks `useFeatureFlags` with only `ragChat` and `interview.enabled`; the widget must treat missing `homeProgress`/`progressTracking`/`learningPlan` as off so existing tests keep passing.
- Use `Promise.allSettled` so partial failures still render.
- Do not call the actions for guests or when flags are off.
- Server actions already use `logError`; if any new server code is added it must too.
