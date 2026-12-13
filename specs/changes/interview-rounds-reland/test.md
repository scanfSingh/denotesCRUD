# Test Plan: interview-rounds-reland

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1a | start route uses resolved flag | DB flag on + static off stores posted round/mode/adaptive; DB off + static on stores technical/real/false; `getFeatureFlags` rejecting falls back to static | app/api/interview/__tests__/start.rounds.test.ts | auth, mongodb, store, generator, `@/lib/featureFlagOverrides`, `@/lib/featureFlags` |
| 1b | actions use resolved flag | practice session behaves as practice (feedback returned) only when resolved flag on; flag off returns real-mode shape | app/__tests__/interview-actions.practice.test.ts | getCurrentUserId, store, generator, enforceAiUse, featureFlagOverrides |
| 1c | client fallback | start response without round/mode/adaptive while user chose Practice: no "Practice mode" chip, no feedback panel after answer | app/mock-interview/__tests__/page.practice.test.tsx | fetch, server actions, flags provider |
| 2a | Back to feedback | click "Retry this question" then "Back to feedback": panel and "Next question" visible, `retryInterviewAnswer` not called | app/mock-interview/__tests__/page.practice.test.tsx | server actions |
| 2b | Retry failure returns to panel | retry action returns `{success:false,error}` or rejects: panel visible with error text, "Next question" works | app/mock-interview/__tests__/page.practice.test.tsx | server actions |
| 3a | retry refuses completed/time-up | status completed -> error, no `enforceAiUse`, no generator, no store write; time-up -> error likewise | app/__tests__/interview-actions.practice.test.ts | store, `isInterviewTimeUp`, enforceAiUse, generator |
| 3b | conditional writes | `updateOne` filter for `recordTurnFeedback` and `setTurnBest` includes `status: "in_progress"` | lib/interview/__tests__/store.test.ts | mongodb collection mock |
| 4 | no raw model text as question | non-JSON text, feedback-JSON-with-no-question, truncated JSON containing `"question":"..."`, object with `lastScore` only, empty reply: question is extracted or equals the safe fallback and never contains the raw text/feedback/score; spans practice, real+adaptive, and flag-off paths | lib/interview/__tests__/generator.rounds.test.ts, lib/interview/__tests__/generator.test.ts | fetch / Gemini+Groq clients, spend metering |
| 5a | mic teardown | unmount while recording: handlers nulled before `stop()`, `abort()` called, simulated `onend` after unmount does not call `start()`; also covers Type-switch unmount | app/components/__tests__/AudioRecorder.test.tsx | fake `SpeechRecognition` on window |
| 5b | daily-practice consumer | unmounting the recorder (switch to Type) leaves the fake recognition stopped (reuse 5a fake) | app/components/__tests__/AudioRecorder.test.tsx (+ existing daily-practice card test if present) | fake SpeechRecognition |
| 6 | stale answer | retry with higher score replaces last answer text in chat; lower/equal score keeps first answer | app/mock-interview/__tests__/page.practice.test.tsx | server actions |
| 7a | focus after Retry | `document.activeElement` is the answer textbox | app/mock-interview/__tests__/page.practice.test.tsx | server actions |
| 7b | focus on panel | heading "Feedback on this answer" has `tabIndex=-1` and is focused when the panel mounts | app/mock-interview/__tests__/AnswerFeedbackPanel.test.tsx | none |
| 8 | best score gating | no "Best score so far" on first feedback; shown after one retry | app/mock-interview/__tests__/AnswerFeedbackPanel.test.tsx, page.practice.test.tsx | server actions |
| 9 | history best score | detail with practice turns having `bestScore` renders "Best: N / 10"; real or missing bestScore renders none | app/mock-interview/__tests__/page.practice.test.tsx | `getMyInterviewDetail` |
| 10 | default OFF | env unset / "false" / "1" -> false; "true" -> true (use `jest.isolateModules` / `resetModules`) | lib/__tests__/featureFlags.roundsPractice.test.ts | process.env |
| 11 | flag off unchanged | existing page/start/action suites pass; flag-off cases still assert no round/mode UI, real-mode flow, no feedback panel | existing suites (page.test.tsx, start tests, interview-actions tests) | as existing |

## Notes
- Tests mock Mongo and AI; no real services.
- Server-action test files must not rely on non-async exports from "use server" modules.
- Visual layout (chip styling, 44px targets) remains unchanged from the original spec and is not re-tested; real browser mic/focus behaviour (actual SpeechRecognition, screen reader announcement) cannot be unit-tested and is recorded as a manual check by the owner after enabling the flag in /admin/flags.
- DB-stored stale `roundsPractice: true` value (D9) is an operational check, not unit-testable.
