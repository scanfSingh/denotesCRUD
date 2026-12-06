# Signoff: interview-rounds-practice-mode

Generated: 2026-12-05T16:10:58Z
Branch: feature/interview-rounds-practice-mode

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All tasks ticked |
| 2 Spec conformance | pass | Rejection items A-D resolved; design.md/proposal.md updated for real+adaptive hidden score |
| 3 Acceptance criteria | pass | See below; no tests deleted/skipped |
| 4 Safety and hygiene | pass | Actions use getCurrentUserId; route uses auth(); no secrets; no new env vars (flag documented) |
| 5 Jest | pass | 255 suites, 2643 tests |
| 6 tsc + build | pass | tsc exit 0, npm run build exit 0 |

## Hidden real-mode score
- Generator returns lastScore only when mode=real, adaptive, not final, with an answer (lib/interview/generator.ts:242, 360-370).
- app/interview-actions.ts:174-182 uses it only via nextLevel and appendQuestion(..., level); the response is { success, done:false, question } (no score). It is not passed to recordTurnFeedback/setTurnBest, and persistAnswerScores uses only the final call's scores, so it is never stored as an answer score or fed to the verdict.
- Test: app/__tests__/interview-actions.practice.test.ts:121-141 (exact response equality, no feedback/best recorded, level hard/easy/same).

## Acceptance Criteria
- [x] Round radio group, Technical default — app/mock-interview/RoundModePicker.tsx:26-27; RoundModePicker.test.tsx
- [x] Mode radio group, Practice default — RoundModePicker.tsx:46-47; RoundModePicker.test.tsx
- [x] "Starting level" + adaptive checkbox/hint — app/mock-interview/page.tsx:765,796; page.practice.test.tsx
- [x] Start button label — page.tsx:843, lib/interview/rounds.ts buildStartLabel; rounds.test.ts, page.practice.test.tsx
- [x] Start request fields + enum normalisation — app/api/interview/start/route.ts:77-79; start.rounds.test.ts
- [x] Per-round prompt style/rubric — lib/interview/generator.ts buildSystemPrompt; generator.rounds.test.ts:32
- [x] Practice feedback panel — AnswerFeedbackPanel.tsx:41-68; AnswerFeedbackPanel.test.tsx, page.practice.test.tsx
- [x] One call per answer, one for retry — interview-actions.ts submitInterviewAnswer / retryInterviewAnswer; interview-actions.practice.test.ts
- [x] enforceAiUse on all AI calls — interview-actions.ts (submit, retry, end), start/route.ts:124; practice tests, start.rounds.test.ts
- [x] Retry keeps best score — interview-actions.ts retryInterviewAnswer (isNewBest); interview-actions.practice.test.ts:157+
- [x] Malformed feedback fallback — rounds.ts sanitizeAnswerFeedback, generator.ts parseResult; generator.rounds.test.ts, page.practice.test.tsx
- [x] Top-bar chips/level — page.tsx:858-863; page.practice.test.tsx
- [x] Adaptive transitions (practice + real hidden) — rounds.ts nextLevel; interview-actions.ts:174-195; rounds.test.ts, practice action tests
- [x] Real mode unchanged — interview-actions.ts:174-185; practice tests, page.practice.test.tsx
- [x] Practice excluded from verdict/report card — jobReadyVerdict.ts:29, snapshot.ts:62, report-card-actions.ts:89,94; practiceExclusion.test.ts, report-card-actions.test.ts, answerScoreStore.test.ts:82-103
- [x] Practice feeds topic stats/learning plan — answerScoreStore.ts (realOnly opt-in only); progress/answerScoreStore tests
- [x] History labels — page.tsx, interview-actions.ts summaries, sessionView.ts; sessionView.test.ts, page.practice.test.tsx
- [x] Old-session defaults — rounds.ts normalizeSessionSettings; rounds.test.ts, store.test.ts
- [x] Flag off unchanged — interview-actions.ts sessionSettings, route.ts:77-79, page.tsx roundsOn; practice tests, start.rounds.test.ts
- [x] Accessible/44px/theme — fieldset/legend + min-h-11 at RoundModePicker.tsx:20; sizing/mono-theme not assertable in jsdom (test.md Notes), verified by reading code

## Known issues
None blocking. Minor: design.md retains a contradictory sentence about next level using best score (noted previously; non-blocking).

## Reverted (6 Dec 2026)
Reverted from `main` at the owner's request after glitches were reported in the mock interview in production. The code changes from PR #39 were rolled back; this spec is kept as the record. Re-landing needs a new change that first reproduces and fixes the reported glitches.
