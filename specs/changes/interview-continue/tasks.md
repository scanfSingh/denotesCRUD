# Tasks: interview-continue

One engineer builds both groups: Group A first, then Group B. The file lists are in design.md "Impacted Files". Each task starts with its failing test (test.md). `tsc` may fail between the groups only because `PastInterviews.test.tsx` and the page do not know the new fields yet.

## Implementation Checklist

### Group A: server, flag and docs (owner: backend-engineer)
Depends on nothing.
- [x] A1 Add the types, the lease constant and every new text (12, 12b, 12h, 13, 13c, 14c, 15d)
- [x] A2 Add `$gt` to `fakeSessions.ts`, then `claimQuestion`, `releaseQuestion`, `remainingMs`, and the claim handling in `appendNextQuestion`, `saveAnswer` and `storeReport` (13, 14b, 14d)
- [x] A3 Take, use and release the claim in `askNextQuestion`; share the re-read helper with `explainRefusedAnswer`. Depends on A2 (14a to 14g)
- [x] A4 Return `turns` from `storedStep` when the interview moved further. Depends on A3 (14c)
- [x] A5 Add `continueInterview`, and `remainingMs` and `canContinue` in the list. Depends on A2 (12, 13, 15, 16)
- [x] A6 Update the existing test for two simultaneous submits (R1-8f): one gets the question, the other the 14c reply, one AI call. Say so in the test name
- [x] A7 Update the flag label with its test, `FEATURE_FLAGS.md`, `MOCK_INTERVIEW_SETUP.md` ("Finishing an interview": continuing and the question claim) and the action list in `roadmap.md` (17)

### Group B: interview page (owner: frontend-engineer)
Depends on Group A.
- [x] B1 Use `remainingMs` and `receivedAt` for the row confirmation instead of `createdAt` (13a, R1-2a, R1-3)
- [x] B2 Add the Continue button to `PastInterviews.tsx`: countdown, pending state, messages, focus and layout. Depends on B1 (12, 12b, 12f to 12h, 13b, 13c, 15b to 15d, 17a)
- [x] B3 Add `openInterview`, the shared lock with Start, and the reset of what was left behind. Depends on B2 (12c, 12d, 12g, 12h, 13)
- [x] B4 Add the clock note, the description of the answer box, and the log's focus and jump. Depends on B3 (13, UX)
- [x] B5 Fetch a missing question after opening; loading text; `result.turns`; no open question after time ran out. Depends on B3 (13d, 14, 14c, 14e)
- [x] B6 Header text, typing dots, voice only for an open question, `canReplay`. Depends on B5 (14, UX)
- [x] B7 Update the existing page tests for the new row fields and the header text

### After both groups
- [x] C1 `npx tsc --noEmit`, the full Jest suite and `npm run build`
- [x] C2 The database check on an in-memory MongoDB stand-in, and the browser check, items 1 to 6, in test.md. A real MongoDB and a screen reader were not available: listed as open in test.md, "What was run"

## Notes
- No new dependency, environment variable, flag, index, component file or migration.
- Do not change the names or parameter counts of the existing actions, or the R1-8a text.
- Do not refactor the setup form, learning plan card or video code.
- Log ids, codes and counts only; never answers, questions, CV text or provider replies.
