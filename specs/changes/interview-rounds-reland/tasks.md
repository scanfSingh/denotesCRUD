# Tasks: interview-rounds-reland

## Implementation Checklist
- [ ] T1 `lib/featureFlags.ts`: default `interview.roundsPractice` OFF (`=== "true"`); update any fixtures/tests that assumed default on.
- [ ] T2 `lib/interview/store.ts`: add `status: "in_progress"` to the filters of `recordTurnFeedback` and `setTurnBest` (defect 3b).
- [ ] T3 `lib/interview/generator.ts`: add `SAFE_FALLBACK_QUESTION` and `extractQuestion`; make `parseResult` never return raw `cleaned` as the question (defect 4).
- [ ] T4 `app/api/interview/start/route.ts`: resolve rounds flag with `getFeatureFlags()` (try/catch fallback to static flag) (defect 1a).
- [ ] T5 `app/interview-actions.ts`: resolve the flag via `getFeatureFlags()` in submit/retry/end/other readers of `sessionSettings`; keep exports async-only (defect 1b).
- [ ] T6 `app/interview-actions.ts` `retryInterviewAnswer`: refuse when status != in_progress or `isInterviewTimeUp(doc)` before `enforceAiUse` (defect 3a).
- [ ] T7 `app/components/AudioRecorder.tsx`: mountedRef, null handlers, `stop()` + `abort()` on unmount, guard restarts (defect 5).
- [ ] T8 `app/mock-interview/AnswerFeedbackPanel.tsx`: focusable heading focused on mount, `showBest` gating, optional error text (defects 7b, 8, 2b).
- [ ] T9 `app/mock-interview/page.tsx`: setSession fallback to defaults (defect 1c).
- [ ] T10 `app/mock-interview/page.tsx`: "Back to feedback" button and return-to-panel-with-error on retry failure (defect 2).
- [ ] T11 `app/mock-interview/page.tsx`: replace last answered turn's answer when retry becomes the new best (defect 6).
- [ ] T12 `app/mock-interview/page.tsx`: focus textarea after Retry; track retry count so best score shows only after a retry (defects 7a, 8).
- [ ] T13 `app/mock-interview/page.tsx`: history detail shows "Best: N / 10" per practice turn (defect 9).
- [ ] T14 Tests per `test.md` (new and updated; never weaken existing assertions).
- [ ] T15 Docs: FEATURE_FLAGS.md, MOCK_INTERVIEW_SETUP.md, PRODUCTION_CHECKLIST.md (default OFF, enable via /admin/flags, stale DB value check).

## Notes
- Order: T1-T3 (lib) -> T4-T6 (server) -> T7 -> T8 -> T9-T13 (page) -> T14 -> T15.
- Anything exported from `app/interview-actions.ts` must be an async function; put constants/helpers in `lib/`.
- The existing server/route tests mock `@/lib/featureFlags`; after T4/T5 they must also mock `@/lib/featureFlagOverrides` (`getFeatureFlags`). Keep the flag-off assertions.
- With the flag off nothing user-visible may change; run the full Jest suite, `npx tsc --noEmit`, and `npm run build`.
- Spec for the original behaviour: `specs/changes/interview-rounds-practice-mode/`.
