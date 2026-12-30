# Signoff: feedback-per-answer

Generated: 2026-12-30T10:40:31Z
Branch: feature/feedback-per-answer (HEAD d0c9ca5, base 18c4084)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All ticked, with code in the diff; 4.2 was run by the test engineer |
| 2 Spec conformance | ✅ | Contracts and files match design.md |
| 3 Acceptance criteria | ✅ | See below. No test file deleted, no test skipped or weakened |
| 4 Safety and hygiene | ✅ | Reads are scoped to the signed-in user. No debug output, new dependency or environment variable |
| 5 Jest | ✅ | 417 suites, 5538 tests passed, run by the reviewer on this HEAD as two shards |
| 6 tsc and build | ✅ | Both exit 0, run by the reviewer on this HEAD |

## Acceptance Criteria
Test names are the short names in test.md.

- [x] 1 Score and tip after each answer: `app/mock-interview/Transcript.tsx:32`, `app/reports/interview/[id]/page.tsx:58`; `list`, `scores`, `print`
- [x] 1a Same report right after finishing and later: `app/interview-actions.ts:145`, `app/mock-interview/InterviewReport.tsx:119`; `actions`, `scores`
- [x] 1b "Not scored": `lib/interview/answerResult.ts:10`; `result`, `match`, `list`, `print`
- [x] 1c Score only beside its own answer: `lib/interview/reportScores.ts:16`; `match`
- [x] 1d Unanswered questions: `lib/interview/answerResult.ts:15`; `result`, `list`
- [x] 1e Scores that cannot be read: `lib/interview/reportScores.ts:40`; `match`, `actions`, `list`, `print`
- [x] 1f Practice "Best" line: `lib/interview/answerResult.ts:10`, `app/mock-interview/InterviewReport.tsx:22`; `result`, `list`, `scores`, `print`
- [x] 1g Scores flag off and on again: `lib/interview/reportScores.ts:35`; `match`, `actions`, `scores`, `print`
- [x] 1h No AI call and no stored change on opening: `app/interview-actions.ts:653`; `actions`
- [x] 1i Owner only: `lib/interview/answerScoreStore.ts:88`; `actions`, `answerScoreStore.test.ts`
- [x] 2, 2c Role required on the server, before anything is saved: `app/api/interview/start/route.ts:73`; `route`
- [x] 2a, 2b Messages, focus and kept input: `app/mock-interview/MockInterviewApp.tsx:485`; `role`
- [x] 2d Server refusal under the field: `app/mock-interview/MockInterviewApp.tsx:515`; `role`
- [x] 2e Trimmed role, no default: `app/api/interview/start/route.ts:73`; `route`, `role`, existing continue and finish suites
- [x] 2f, 2g, 2i Suggested role: `app/mock-interview/MockInterviewApp.tsx:331`; `role`
- [x] 2h Earlier default skipped: `lib/interview/setupPrefill.ts:15`, `app/interview-actions.ts:622`; `setupPrefill.test.ts`, `interview-actions.test.ts`
- [x] 3, 3b, 3c, 3e Minimum applied at the finish: `lib/interview/finish.ts:155`, `lib/interview/sessionView.ts:41`; `finish`, `sessionView.test.ts`
- [x] 3a Left out of the verdict and card only: `lib/interview/jobReadyVerdict.ts:33`, `lib/reportCard/snapshot.ts:68`; `practiceExclusion.test.ts`, `answerScoreStore.test.ts`
- [x] 3d Minimum stored at the start: `lib/interview/store.ts:114`; `store.finish.test.ts`, `finish`
- [x] 3f Text and label without a verdict: `lib/interview/jobReadyVerdict.ts:88`, `:97`; `jobReadyVerdict.test.ts`, `JobReadyVerdict.test.tsx`
- [x] 3g, 3h, 3i Line above the start button: `app/mock-interview/MockInterviewApp.tsx:1167`; `minimum`
- [x] 3l "Can count towards Job ready.": `lib/interview/rounds.ts:79`; `rounds.test.ts`
- [x] 3j, 3k Note in the report: `lib/interview/messages.ts:130`, `app/mock-interview/InterviewReport.tsx:104`, `:168`, `app/reports/interview/[id]/page.tsx:40`; `messages.test.ts`, `sessionView.test.ts`, `data.test.ts`, `minimum`, `print`
- [x] 4a Home page wording: `app/components/home/guestFeatures.ts:92`, `:160`; `home`
- [x] 4b Mock interview page wording: `app/components/mockInterview/landingContent.ts:46`; `landing`
- [x] 4c Rule in the public answers: `app/components/home/guestFeatures.ts:243`, `app/components/mockInterview/landingContent.ts:92`; `home`, `GuestHome.threshold.test.tsx`, `landing`
- [x] 4d Report card wording: `app/u/[slug]/ReportCardView.tsx:121`; `app/u/[slug]/__tests__/page.test.tsx`
- [x] 4e Docs: `MOCK_INTERVIEW_SETUP.md:133`, `:215`, `:287`, `FEATURE_FLAGS.md:101`, `:104`, `:114`; read by the reviewer

## E2E evidence
Not run by the reviewer. The test engineer reported that items 1 to 8 of test.md passed on the production build in Chrome at 375 and 1280 px, with no AI call when opening reports, and an existing verdict and shared card unchanged compared with the earlier build. The product owner then accepted stories A to E on a build of this HEAD.

## Known issues
- Saving scores follows the environment default of the scores flag, and showing them follows the admin setting. If the environment turns it off and the admin page turns it on, answers read "Not scored" (design.md, Risks).
- The verdict looks at the 50 most recent completed interviews, including those that do not count. This limit existed before this change.
- With `INTERVIEW_MAX_TURNS` below 5, no new interview can count towards "Job ready"; MOCK_INTERVIEW_SETUP.md says so.
- Not tested in the browser: a screen reader, and an interview that runs out of time. Automated tests cover the time-up finish and the accessible names and descriptions.
