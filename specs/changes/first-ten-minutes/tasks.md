# Tasks: first-ten-minutes

Two engineers work at the same time on separate files (design.md, "Impacted Files"). Each task starts with its failing test (test.md). Nobody edits a file of the other owner. Until both are done, `tsc` may fail only on `emailSent` and `failed`.

## Implementation Checklist

### Group A: server (owner: backend-engineer)
- [x] A1 Add `lib/security/returnPath.ts`. Do this first; B3 uses it (AC-1.6)
- [x] A2 Add `sendAccountExistsEmail` (AC-3.5)
- [x] A3 Change `registerUser` to the six steps and `RegisterResult`. Depends on A2 (AC-3.3 to 3.7)
- [x] A4 Move the resend work into `after()`, with the new reply texts (AC-3.8, 3.9)
- [x] A5 Update the sign-up and resend lines in `SECURITY_NOTES.md`: what they do now, in neutral words. Depends on A3, A4
- [x] A6 Save the checkpoint copy of `analytics-instrumentation.test.ts` (see "Commits"). Depends on A3
- [x] A7 Record `cv_uploaded` at interview start. Depends on A6 (AC-4.1, 4.2)
- [x] A8 Return and log the failed funnel (AC-4.3, 4.4)
- [x] A9 Write `lastLoginAt` from `events.signIn` (AC-4.6, 4.7)

### Group B: pages (owner: frontend-engineer)
- [x] B1 Change the links on `GuestHome` and `MockInterviewLanding` (AC-1.1, 1.2, 1.5)
- [x] B2 Login page: first form from the URL, switching, followed links, invite with any mode (AC-1.2 to 1.4)
- [x] B3 Login page: return address in all three places, and the Suspense boundary. Depends on A1, B2 (AC-1.5, 1.7)
- [x] B4 Save the checkpoint copy of the login page and its tests (see "Commits"). Depends on B3
- [x] B5 Add `InboxScreen` (AC-3.1 to 3.3, 3.8, 3.11)
- [x] B6 Login page: inbox, rejected calls, resend, focus and message boxes from the UX section. Depends on B4, B5 (AC-3.7, 3.9, 3.11, 3.12)
- [x] B7 Verification banner texts and layout (AC-3.9)
- [x] B8 `useCvUpload`: runs, stall timer, `stalled`, `onFinished` (AC-2.5, 2.6)
- [x] B9 `useHomeData`: readiness timeout (AC-2.4)
- [x] B10 `JobReadyCard` and `ReadinessSummary`: refresh, stopped state, texts, status line, focus. Depends on B8, B9 (AC-2.1 to 2.7)
- [x] B11 `CvSection`: stopped state. Depends on B8 (AC-2.7)
- [x] B12 `FunnelSection` failed state and "Not recorded" (AC-4.3, 4.4, 4.8)

### After both groups (owner: backend-engineer)
- [x] C1 `npx tsc --noEmit`, the full Jest suite and `npm run build`
- [x] C2 The browser check in test.md

## Commits
One per part, by the files in "Impacted Files" and their tests. The spec was committed first, on its own. Two sets of files serve two parts. Copy them to a folder outside the repo at the checkpoint, use the copy for the earlier commit and the final files for the later one:

| Files | Copy at | Copy in | Final in |
|---|---|---|---|
| `app/login/page.tsx`, `app/login/__tests__/page.*.test.tsx` | B4 | Commit 1 | Commit 3 |
| `app/__tests__/analytics-instrumentation.test.ts` | A6 | Commit 3 | Commit 4 |

Without a login copy, both go into commit 3; commit 1 then still opens the sign-in form.
