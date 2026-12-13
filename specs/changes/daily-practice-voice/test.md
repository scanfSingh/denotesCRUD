# Test Plan: daily-practice-voice

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Toggle group, Type default | group "Answer mode" has Type (aria-pressed true) and Speak (false); no recorder; both buttons have `min-h-[36px]` | app/components/home/__tests__/DailyPracticeCard.test.tsx | daily-practice-actions, FeatureFlagsProvider, AudioRecorder |
| 2 | Speak shows recorder, Type hides | click Speak -> recorder stub present, Speak pressed; click Type -> gone | same | AudioRecorder stub exposing buttons that call the props |
| 3 | Transcript appends | empty box + "hello" -> "hello"; typed text + transcript -> joined by one space; textarea still editable | same | AudioRecorder stub |
| 4 | Truncation notice | existing 1990 chars + 50-char transcript -> value length 2000 and "Your answer was trimmed to 2000 characters." visible; editing textarea clears it | same | AudioRecorder stub |
| 5 | Error shown | stub calls onError("Mic denied") -> role="alert" contains it | same | AudioRecorder stub |
| 6 | Disabled while submitting | with pending submit promise, Type/Speak disabled and stub receives `disabled` true | same | unresolved submit promise |
| 7 | Hidden when answered | completed view -> no group, no recorder | same | get returns completed view |
| 8 | Submit sends textarea text unchanged | dictate + edit text, click Submit -> `submitDailyPractice` called once with exact textarea value | same | submit mock |
| 9 | Buttons never submit | clicking Speak/Type/stub buttons does not call submit | same | submit mock |
| 10 | Flag off hides toggle | `voice: false` -> no group; `audioNotes.enabled: false` -> no group; typing still works | same | flags variable |
| 11 | Flag defined | `featureFlags.dailyPractice.voice` is true by default; flagMeta has `dailyPractice.voice` | lib/__tests__/featureFlags.test.ts (or existing flag test file if present) | none |
| 12 | Protected files untouched | verified by reviewer via `git diff --stat` | n/a | n/a |

## Notes
- Mock `../../AudioRecorder` with a stub rendering buttons that invoke `onTranscriptionComplete(text)` and `onError(msg)`, and reflecting `disabled`.
- Not unit-testable: real Web Speech behaviour and browser support messaging (AudioRecorder internals, covered by its own tests); visual placement "beside the label" and 36px rendered height (only class presence is asserted). Reviewer records these as gaps.
