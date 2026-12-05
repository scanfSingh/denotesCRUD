# Tasks: interview-rounds-practice-mode

## Implementation Checklist
- [ ] Add `interview.roundsPractice` flag to `lib/featureFlags.ts` (and `lib/featureFlagOverrides.ts` if flags are enumerated there)
- [ ] Create `lib/interview/rounds.ts` (types, round metadata, `parseRound`/`parseMode`, `nextLevel`, `levelTrend`, `normalizeSessionSettings`, `buildStartLabel`)
- [ ] Extend `lib/interview/store.ts` types (session settings, turn feedback/level/bestScore) and `createInterviewSession`
- [ ] Add store helpers to record turn feedback/level and best score (`recordTurnFeedback`, `setTurnBest`)
- [ ] Add `mode` to `CompletedSessionScore` and `getCompletedSessionScores` (default "real")
- [ ] Add `mode` to `TrendPoint`/`ProgressSessionInput` in `lib/interview/progress.ts` and carry it through `aggregateProgress`
- [ ] Make `computeJobReadyVerdict` ignore practice points
- [ ] Make `buildSnapshot` ignore practice sessions
- [ ] Add `mode` to `interviewAnswerScores` docs and a real-only option for `getAnswerScoresForUser` / `countAnswerScoresForUser`
- [ ] Update `app/report-card-actions.ts` to use real-only answers for skills and question count
- [ ] Refactor generator system prompt into `buildSystemPrompt(round, mode, adaptive)` with per-round style and rubric; include rubric in final-feedback prompt
- [ ] Extend generator JSON contract and add tolerant `parseAnswerFeedback` (combined feedback + question, malformed -> null feedback)
- [ ] Add `generateAnswerFeedback` (retry, feedback only) reusing Gemini/Groq/budget code
- [ ] Update `app/api/interview/start/route.ts` to parse/validate round, mode, adaptive (flag-gated) and store them
- [ ] Update `submitInterviewAnswer` for practice mode (combined call, best score, level recording, adaptive next level)
- [ ] Add `retryInterviewAnswer` server action (practice only, `enforceAiUse`, best-score update)
- [ ] Save practice answer scores with mode and best score in `persistAnswerScores`; keep final feedback for both modes
- [ ] Add round/mode (defaulted) to `InterviewSummary`, `InterviewDetail`, `sessionView.ts`
- [ ] Create `app/mock-interview/RoundModePicker.tsx` (two fieldset/legend radio-card groups)
- [ ] Create `app/mock-interview/AnswerFeedbackPanel.tsx`
- [ ] Update setup form in `app/mock-interview/page.tsx` ("Starting level", adaptive checkbox, picker, start label, send fields only when flag on)
- [ ] Update interview screen in `page.tsx` (practice chips, feedback panel, retry/next, held next question)
- [ ] Show round/mode labels in history list and detail in `page.tsx`
- [ ] Write tests per `test.md`
- [ ] Update FEATURE_FLAGS.md and MOCK_INTERVIEW_SETUP.md

## Notes
- Order: types/lib first, then generator, then store/actions/route, then components, then page, then docs.
- Existing tests mock `generateInterviewTurn` and the store; keep `InterviewResult` backwards compatible (new fields optional) so they still pass.
- Verdict consumers pass `view.trend` directly, so the filter must live inside `computeJobReadyVerdict` and `buildSnapshot`, not only in callers.
- Never log answer text; feedback strings are sanitised plain text (no HTML) before storing/rendering.
- Flag off: the route and actions must ignore round/mode/adaptive and force technical/real/non-adaptive.
