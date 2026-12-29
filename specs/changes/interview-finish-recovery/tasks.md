# Tasks: interview-finish-recovery

Group A first, then Group B. They share no files; the file lists are in design.md "Impacted Files". Each task starts with its failing test (test.md). `tsc` and the existing tests must pass after each group.

## Implementation Checklist

### Group A: server, flag and docs (owner: backend-engineer)
Depends on nothing.
- [ ] A1 Add `types/interview.ts`, `finishConfig.ts` and `messages.ts` with every proposal text (1 to 6, 8, 9d, 11a)
- [ ] A2 Add the flag, its admin label and the documentation: flag entry, daily limit row and spend cap paragraph in `FEATURE_FLAGS.md`; finishing, attempts and recovery in `MOCK_INTERVIEW_SETUP.md` (F1, F3)
- [ ] A3 Add `fakeSessions.ts`, an in-memory collection that applies the real filters and updates used by the store
- [ ] A4 Rework `lib/interview/store.ts` to the function table, with the new fields and marker; remove the replaced functions (3b, 4b, 7, 8, 9a, 10)
- [ ] A5 Add `getConfirmedProviders` in `lib/ai/budget.ts` (4e)
- [ ] A6 Add `generateFinalReport` and the optional deadline in `generator.ts`; calls without options are unchanged (4b, 6c, 7b)
- [ ] A7 Add `countsTowardVerdict` and carry `excludedFromVerdict` through scores, progress, verdict, snapshot, answer scores, detail and export (9)
- [ ] A8 Add `finish.ts` with the shared finishing function and both side effects. Depends on A4 to A7 (2, 4, 6, 7, 9b)
- [ ] A9 Update `submitInterviewAnswer`, `retryInterviewAnswer`, `endInterviewEarly`, the list and the detail; add `finishPastInterview` and `closePastInterview`. Depends on A8 (1, 2, 3, 5, 6, 8, 10)
- [ ] A10 Export `maxDuration = 60` from `app/mock-interview/layout.tsx` (7b)
- [ ] A11 Update the existing tests whose behaviour changed: a refused limit now comes after the answer is saved, there is no score-0 result, and the removed store functions. State each changed expectation in the test name; do not delete a case without a replacement

### Group B: interview page and leaving (owner: frontend-engineer)
Depends on Group A. Uses only the types, actions and texts from A; if one is missing, ask instead of changing A's files.
- [ ] B1 Add `InlineConfirm.tsx` and `MessageSlot.tsx`; use the strip for "End interview" (2a, 3)
- [ ] B2 Add `PastInterviews.tsx` and move the list out of `MockInterviewApp.tsx`. Depends on B1 (1, 2, 3, F2)
- [ ] B3 Show the detail view independently of the live phase, with focus and the 9d note; the same note in the feedback view and on `app/reports/interview/[id]/page.tsx` (2, 9d)
- [ ] B4 Add `liveNotice.ts` and use it with the slot on the live page; send `{ text, turnIndex }`; wait for a running answer when time ends. Depends on B1 (5, 6e, 7a, 7b, 7d, 8a to 8c)
- [ ] B5 Practice panel: stay in retry mode on refusal, inactive buttons while scoring, hidden buttons after time up. Depends on B4 (5d, 8d)
- [ ] B6 Add `leaveGuard.ts` and `LeaveGuard.tsx`, the `cancelLabel` prop and the check in `handleLogout` (11)
- [ ] B7 Update the existing page tests: mock `next/navigation`, and expect the object argument of `submitInterviewAnswer`

### After both groups
- [ ] C1 `npx tsc --noEmit`, the full Jest suite and `npm run build`; the build output lists `maxDuration: 60` for `/mock-interview`
- [ ] C2 The database check and the browser check in test.md

## Notes
- No new dependency, required environment variable, index or migration.
- `MockInterviewApp.tsx` should end up shorter than its 1360 lines. Do not refactor the setup form, learning plan card or video code.
- Order in A: A1 to A3, then A4 to A7 in any order, then A8, A9. A2 and A10 are independent. Order in B: B1, B2, B3, B4, B5; B6 is independent.
- Log ids, codes and counts only; never answers, questions, CV text or provider replies.
