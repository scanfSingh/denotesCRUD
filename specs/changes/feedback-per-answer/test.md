# Test Plan: feedback-per-answer

Write the failing test first. No test calls a real service, and none asserts elapsed time; replies that arrive late use a held promise. "Fake" = `lib/interview/__testutils__/fakeSessions.ts`.

Files: `match` = `lib/interview/__tests__/reportScores.test.ts`, `result` = `lib/interview/__tests__/answerResult.test.ts`, `actions` = `app/__tests__/interview-actions.scores.test.ts` (fake), `list` = `Transcript.test.tsx`, `scores` = `page.scores.test.tsx`, `role` = `page.role.test.tsx`, `minimum` = `page.minimum.test.tsx` (the last four in `app/mock-interview/__tests__`), `print` = `app/reports/__tests__/pages.test.tsx`, `route` = `app/api/interview/__tests__/start-role.test.ts`, `finish` = `lib/interview/__tests__/finish.test.ts`, `home` = `guestFeatures.test.ts`, `landing` = `MockInterviewLanding.test.tsx`. Other names are existing suites.

## Coverage Map
| # | Behaviour to assert | Test file |
|---|---|---|
| 1 | "Score: 7/10" and "Tip: ..." are in the same list item as their answer, after it; score, summary and lists stay | `list`, `scores`, `print` |
| 1a | Last answer, "End interview", time up, a continued interview and the Report tab button return the same `detail` as `getMyInterviewDetail` afterwards. The page shows it after "Start another interview". A reply without `detail` shows the report without a transcript | `actions`, `scores` |
| 1b | No rows, and rows for some answers: "Not scored" exactly at the answers without one | `match`, `list`, `print` |
| 1c | Blank turns before and between answers do not shift scores. A different question, answer or index gives no score or tip; so do scores of 0, 11, NaN and text. Two identical answers keep their own scores | `match` |
| 1d | An unanswered or whitespace-only turn has no line and no tip | `result`, `list` |
| 1e | A rejected read: the action succeeds with `scores: "unavailable"`; the message shows once, no "Score", "Not scored" or tip, "Best" stays; only ids are logged | `match`, `actions`, `list`, `print` |
| 1f | Every rule of `answerResult`; "Best" and a tip together; practice with rounds off shows "Score"; the print page shows "Score" for practice | `result`, `list`, `print` |
| 1g | Flag off: rows not read, no `scores` in the reply, no transcript after finishing, past report and print page without new lines. On again: the stored scores | `match`, `scores`, `print` |
| 1h | Opening and reopening: no generator, limit or budget call; the session is deeply equal before and after | `actions` |
| 1i | Rows are read with the session user's id; another user's interview gives null or "Interview not found" and no read | `actions`, `answerScoreStore.test.ts` (exists) |
| 1 (open) | Replies while a real interview is open, and `continueInterview`, have no score, tip or `detail` | `actions`, `interview-actions.continue.test.ts` |
| 1 (public) | The public card has no question, answer or tip text | `lib/reportCard/__tests__/privacy.test.ts` (exists) |
| 2, 2c | Missing, empty, whitespace-only and non-text role, each with and without a file: 400 with the exact body; `parseResumeFile`, `saveUserResume`, `enforceAiUse`, the generator and `createInterviewSession` not called. Signed out and switched off still come first | `route` |
| 2a | Click and Enter without a role: the alert, `aria-invalid`, focus on the field, no request; typing removes it | `role` |
| 2b | Both alerts, focus on the file input; skills, round, level and duration kept. With only the role missing, a chosen file is kept | `role` |
| 2d | A `ROLE_REQUIRED` reply shows under the field and not above the button; another error shows above the button | `role` |
| 2e | "  Backend  " is sent and stored as "Backend"; a session stored with an older role still opens, continues and finishes | `route`, `role`, existing continue and finish suites |
| 2f | The newest given role is filled in with the hint; with a saved CV one click starts with it; editing removes the hint | `role` |
| 2g | `?role=` wins. With a held list reply: typed text stays, a cleared field stays empty, an untouched one is filled and its error goes. A later list changes nothing | `role` |
| 2h | Blank and "Software Engineer" are skipped and the next row is used; with a stored minimum "Software Engineer" is suggested (part 3) | `setupPrefill.test.ts`, `interview-actions.test.ts`, `role` |
| 2i | Empty list, no usable row, rejected list: empty field, no alert | `role` |
| 3, 3b | 4 answers excluded, 5 not, blank ones not counted, for "live" and "report-tab"; the marker is on the session and the score rows; 1 to 4 answers still give a report, none closes | `finish` |
| 3a | A short interview is not in the verdict or the card's counts, but is in the trend | `practiceExclusion.test.ts` and `answerScoreStore.test.ts` (exist) |
| 3c | No stored minimum, with and without `schemaVersion`, 1 answer: result as today | `finish` |
| 3d | Every new session stores the constant, also practice. A stored minimum of 3 with 3 answers counts; one of 7 with 5 answers does not | `store.finish.test.ts`, `finish` |
| 3e | Recovery rule as today. Practice with a minimum and 1 answer: no marker, no `tooFewAnswers` | `finish`, `sessionView.test.ts` |
| 3f | Exact summary; the label contains the same words, also for none | `jobReadyVerdict.test.ts`, `JobReadyVerdict.test.tsx` |
| 3g to 3i | The line for real and practice, changed in the same element; the real text when rounds are off; the button is described by it; none with either flag off | `minimum` |
| 3l | The exact description of the real mode | `rounds.test.ts` |
| 3j, 3k | "1 answer" and "3 answers" with the stored minimum; every case of `verdictNote`; right after finishing, past and print. An unmarked short interview sends no `tooFewAnswers` | `messages.test.ts`, `sessionView.test.ts`, `data.test.ts`, `minimum`, `print` |
| 4a, 4b | New sentences; old ones gone; absent with the scores flag off | `home`, `landing` |
| 4c, 4d | New sentences use the constant; 4c is absent with the verdict off | `home`, `GuestHome.threshold.test.tsx`, `landing`, `app/u/[slug]/__tests__/page.test.tsx` |
| 4e | Docs read against the behaviour | review |

**Existing tests that need a role, nothing else:** the start helpers and single starts in the nine page suites and six server suites marked "role" in design.md. In `page.test.tsx`, "shows resume errors inline" stays without a role: it looks only inside the resume field. In `page.continue.test.tsx`, only `pickCv` changes.

## Browser check (4.2)
Chrome, production build, throwaway database, AI stand-in outside the repo, no real keys. At 375 and 1280 px, once by keyboard only.
1. With a saved CV and an earlier role: one click starts. Without both: two messages, focus on the file input.
2. Real interview, 3 answers, End: note, transcript with scores and tips. Same content in the past report and the PDF preview.
3. Real interview, 5 answers: no note; it appears in the verdict and the 3-answer one does not.
4. Practice, 1 answer: "Best" line and tip, no note. Change the mode in the form: the line changes.
5. Delete one score row, then all: "Not scored" where expected. A session from before this change opens.
6. Scores flag off, then on; verdict flag off: 1g, 3i and 3k.
7. 40 questions, a long tip and one very long word: nothing overflows.
8. Home, mock interview page and a shared card: the new wording, and no per-answer content on the card.
