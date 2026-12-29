# Signoff: interview-continue

Generated: 2026-12-29T20:41:34Z
Branch: feature/interview-continue (HEAD 06cd667, base 3de0033)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | A1 to A7, B1 to B7, C1 and C2 ticked, with code in the diff. C2 was done on a database stand-in and without a screen reader, as the task says |
| 2 Spec conformance | ✅ | Data model, contracts and UI match design.md, including its recorded deviations. Every changed file is in Impacted Files |
| 3 Acceptance criteria | ✅ | See below. No test deleted or skipped; the changed release 1 expectations are the three that test.md names |
| 4 Safety and hygiene | ✅ | `continueInterview` checks the session and scopes by user; no secrets, debug output, new dependency or environment variable |
| 5 Jest | ✅ | 378 suites, 4944 tests passed, run by the reviewer on this HEAD as two shards instead of one command |
| 6 tsc and build | ✅ | Both exit 0, run by the reviewer on this HEAD |

The reviewer also broke the code in ten places in a scratch copy (claim, token, release, shared lock, time source, late question, open report, leaving the page, focus); the tests failed each time.

## Acceptance Criteria
Tests are in the `__tests__` folder beside the code, or in `app/__tests__` for the actions.

- [x] 12 Continue an unfinished interview — `app/mock-interview/PastInterviews.tsx:105`, `:193`, `:286`, `app/mock-interview/MockInterviewApp.tsx:490`, `app/interview-actions.ts:438`, `:582`; tests `PastInterviews`, `page.continue`, `interview-actions.continue`, `messages`
- [x] 13 The clock — `lib/interview/store.ts:121`, `app/mock-interview/MockInterviewApp.tsx:516`, `:1127`, `app/mock-interview/PastInterviews.tsx:102`; tests `store.finish`, `page.continue`, `PastInterviews`
- [x] 14 A missing next question — `lib/interview/store.ts:206`, `:227`, `:243`, `app/interview-actions.ts:198`, `:216`, `app/mock-interview/MockInterviewApp.tsx:363`, `:590`; tests `store.finish`, `interview-actions.continue`, `interview-actions.finish`, `page.continue`, `liveNotice`, `layout`
- [x] 15 Two tabs or devices — `app/interview-actions.ts:446`, `app/mock-interview/PastInterviews.tsx:59`; tests `interview-actions.continue`, `PastInterviews`
- [x] 16 Own interviews only, no private fields — `app/interview-actions.ts:443`, `lib/interview/sessionView.ts:31`; tests `interview-actions.continue`, `interview-actions.finish`
- [x] 17 Flag — `app/mock-interview/PastInterviews.tsx:103`, `lib/admin/flagMeta.ts:70`, `FEATURE_FLAGS.md:101`; tests `PastInterviews`, `page.continue`, `featureFlags.finishRecovery`
- [x] T The listed cases are covered by the tests above
- [x] Release 1 criteria 4 to 8 keep holding: their tests pass. Only R1-8f changed as designed: the second of two simultaneous submits gets the 14c reply

## Known issues
- **Not checked on a real MongoDB.** The database check and the browser check used an in-memory stand-in that speaks the MongoDB protocol, and the AI service was a stand-in too. The results are recorded in test.md; the reviewer did not repeat them.
- **Not checked:** a screen reader (test.md, item 7), a real phone, other browsers, a working camera, real AI services. The keyboard check was done at desktop width only.
- The later change to the scroll position on opening was reported as checked in Chrome at 375x812, 768x1024 and 1280x850. test.md does not record this, and its Jest count (4941) is from before the last three tests. (test.md was brought up to date after this review.)
- While old and new server versions overlap in a deploy, a question can be fetched twice, though only one is stored, and a list from the old version finishes or closes an interview without asking first (design.md, Risks).
- Found by reading, not reproduced: when an interview that was finished elsewhere is still on screen with its time over, a timer tick in the few milliseconds while Continue opens another interview could mark the new one as "Time's up" (`app/mock-interview/MockInterviewApp.tsx:344`, `:814`). A reload clears it and no answer is lost.
