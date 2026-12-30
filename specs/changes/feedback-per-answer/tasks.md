# Tasks: feedback-per-answer

Three parts, one commit each, one engineer end to end per part. They share files, so they run in this order. Exact files per part: design.md, "Impacted Files". Each task starts with its failing test (test.md).

## Implementation Checklist

### Part 1: scores beside the answers (owner: backend-engineer)
Depends on nothing. Criteria 1, 4a, 4b.
- [ ] 1.1 Add the types, `reportScores.ts` and `answerResult.ts` with their tests (1b to 1g)
- [ ] 1.2 Return `detail` with scores from every finish path and from the past report; remove the duplicated `InterviewDetail` interface. Depends on 1.1 (1a, 1h, 1i)
- [ ] 1.3 Add `Transcript.tsx`; use it in `InterviewDetailView` and, last, in `FeedbackView`. Depends on 1.2 (1, 1a)
- [ ] 1.4 Show scores and tips on the print page. Depends on 1.1 (1, 1e)
- [ ] 1.5 Wording 4a and 4b with their tests; MOCK_INTERVIEW_SETUP.md ("Progress tracking", "Past interviews") and the `progressTracking` entry in FEATURE_FLAGS.md

### Part 2: a role is required (owner: frontend-engineer)
Depends on part 1. Criteria 2 to 2i.
- [ ] 2.1 Refuse a missing role in the start route, before the CV is read; send a role in the existing route tests (2, 2c, 2e)
- [ ] 2.2 Check, error, focus and server refusal in the form; type a role in the existing page tests. Depends on 2.1 (2a, 2b, 2d)
- [ ] 2.3 `isGivenRole`, `roleGiven` in the list, the suggestion and its hint. Depends on 2.2 (2f to 2i)
- [ ] 2.4 MOCK_INTERVIEW_SETUP.md: role required, suggestion, "Step 3"

### Part 3: minimum number of answers (owner: backend-engineer)
Depends on part 2. Criteria 3 to 3k, 4c, 4d.
- [ ] 3.1 Add the constant, store it on new sessions, and extend `isGivenRole` (2h, 3c, 3d)
- [ ] 3.2 `answerShortfall`, and the exclusion in `finish.ts`. Depends on 3.1 (3, 3a, 3b, 3e)
- [ ] 3.3 `tooFewAnswers` and `verdictNote` in both reports and on the print page. Depends on 3.2 (3j, 3k)
- [ ] 3.4 The line above the start button, and the verdict texts (3f to 3i)
- [ ] 3.5 Wording 4c and 4d with their tests; MOCK_INTERVIEW_SETUP.md ("Job ready verdict", "Finishing an interview", the `INTERVIEW_MAX_TURNS` note) and the `jobReadyVerdict` and `reportCard` entries in FEATURE_FLAGS.md

### Final check (owner: backend-engineer)
Depends on parts 1 to 3.
- [ ] 4.1 `npx tsc --noEmit`, the full Jest suite in two shards, `npm run build`
- [ ] 4.2 The browser check in test.md; record what was run and what is still open

## Notes
- No new dependency, flag, environment variable, index, migration or AI call.
- Each part passes `tsc` and its own tests before its commit, and its texts are true without the later parts.
- Do not change `toSavedTurns`, `saveAnswerScores`, the export files, daily practice, or the names and parameters of the actions.
- Do not weaken a test that started without a role: give it one. No new assertions on elapsed time.
- Log ids and codes only; never questions, answers, tips, roles or CV text.
