# Test Plan: interview-progress-tracking

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Flag `interview.progressTracking` exists, default on, env `"false"` disables | Flag is true when env unset and false when `NEXT_PUBLIC_FF_INTERVIEW_PROGRESS="false"` (isolateModules); appears in `listToggleableFlags()` | lib/__tests__/featureFlags.progress.test.ts | process.env |
| 2 | Flag off: no scores written, no tab, actions disabled | `submitInterviewAnswer` final step does not call `saveAnswerScores`; `getMyInterviewProgress` returns empty view; `getMyRevisionTip` returns failure; page hides the Progress tab | app/__tests__/interview-actions.test.ts, app/__tests__/interview-progress-actions.test.ts, app/mock-interview/__tests__/page.progress.test.tsx | `@/lib/mongodb`, `@/lib/interview/generator`, `@/lib/interview/answerScoreStore`, `useFeatureFlags` |
| 3 | Scores stored per answered question on completion (natural, time-up, early end) | `saveAnswerScores` called with userId, sessionId, turnIndex, question, topic, score for each answered turn; early end with answers saves; zero answers does not | app/__tests__/interview-actions.test.ts | `@/lib/interview/store`, `answerScoreStore`, `generator`, `app/actions` getCurrentUserId |
| 4 | Sanitization of malformed/out-of-range/missing entries; completion never fails | `sanitizeAnswerScores` clamps 0/15/"7.6" to 1-10 integers, defaults topic to "General", drops unknown/duplicate turns, returns [] for non-arrays; a rejecting `saveAnswerScores` still yields `{success: true, done: true}` | lib/interview/__tests__/progress.test.ts, app/__tests__/interview-actions.test.ts | answerScoreStore (reject) |
| 4b | Generator prompt/parse carries answerScores | `parseResult`-driven `generateInterviewTurn` returns `answerScores` from a mocked Gemini response and tolerates its absence | lib/interview/__tests__/generator.test.ts | global `fetch`, `interviewConfig` keys |
| 5 | Progress tab shows score trend | Renders each completed session's score as `n/10` in chronological order | app/mock-interview/__tests__/ProgressPanel.test.tsx | `app/interview-progress-actions` |
| 6 | Per-topic breakdown, weakest first | `aggregateProgress` returns topics with correct averages/counts sorted ascending; panel renders them in that order with average and count text | lib/interview/__tests__/progress.test.ts, ProgressPanel.test.tsx | none / actions |
| 7 | "Revise next" only weak topics, threshold configurable | Topics with avg >= threshold excluded; avg < threshold with weak answer included; threshold param changes result; ranked by avg then weak count; max 8 | lib/interview/__tests__/progress.test.ts | none |
| 8 | Link to user's matching topic | `matchUserTopics` matches case-insensitively exact and whole-word partial, prefers exact, returns none for unrelated; panel renders a link for matched and none for unmatched | lib/interview/__tests__/progress.test.ts, ProgressPanel.test.tsx | none |
| 9 | "Get a tip" shows tip or inline error | Click calls `getMyRevisionTip(topic)`, shows tip text; failure shows error message and rest of view stays; generator falls back to Groq on Gemini quota error | ProgressPanel.test.tsx, lib/interview/__tests__/revisionTipGenerator.test.ts | actions, `fetch`, `openai` |
| 10 | Empty state | No sessions / no answer data renders the empty-state message and no tip buttons | ProgressPanel.test.tsx | actions |
| 11 | User scoping / auth | Actions return empty/Unauthorized when `getCurrentUserId` is null; store queries include `userId` as an ObjectId filter; `getMyRevisionTip` rejects topics not in the user's data | app/__tests__/interview-progress-actions.test.ts, lib/interview/__tests__/answerScoreStore.test.ts | `app/actions`, `@/lib/mongodb`, `mongodb` ObjectId |
| 12 | Score-0 sessions excluded | `aggregateProgress` omits sessions with score 0 from trend; `endInterviewEarly` fallback feedback does not save answer scores | lib/interview/__tests__/progress.test.ts, app/__tests__/interview-actions.test.ts | none / stores |
| 13 | Docs updated | FEATURE_FLAGS.md contains `NEXT_PUBLIC_FF_INTERVIEW_PROGRESS`; MOCK_INTERVIEW_SETUP.md contains `INTERVIEW_WEAK_SCORE_THRESHOLD` | app/__tests__/progress-docs.test.ts (reads files via fs) | none |

## Notes
- Also keep existing suites green: `app/mock-interview/__tests__/page*.test.tsx` mock `useFeatureFlags` without the new flag, so the Progress tab must default to hidden.
- Visual quality of the sparkline/bars (layout, colour, dark/light legibility) cannot be unit-tested; the reviewer records this as an explicit gap. Tests assert text content and order only.
- LLM output quality of topic labels and tips is non-deterministic and not unit-testable; only parsing/sanitization and fallback behaviour are covered.
- Mongo index creation is not unit-tested (documented only).
