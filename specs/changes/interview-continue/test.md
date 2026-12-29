# Test Plan: interview-continue

Write the failing test first for each task. No test calls a real service. "Fake" = `lib/interview/__testutils__/fakeSessions.ts`, which applies filters, so a refused write is really refused.

Files: `store` = `lib/interview/__tests__/store.finish.test.ts`, `actions` = `app/__tests__/interview-actions.continue.test.ts` (new, with the fake), `finish` = `app/__tests__/interview-actions.finish.test.ts`, `texts` = `lib/interview/__tests__/messages.test.ts`, `rows` = `PastInterviews.test.tsx`, `live` = `page.continue.test.tsx` (new), `recovery` = `page.recovery.test.tsx` (the last three in `app/mock-interview/__tests__`).

"No AI" means that neither `enforceAiUse`, `getConfirmedProviders` nor any generator function was called. "Unchanged" means that the stored document is deeply equal before and after.

## Coverage Map
| # | Behaviour to assert | Test file | Mocks |
| - | ------------------- | --------- | ----- |
| 12, 12a | Both buttons with their labels, for N of 4 and 0; the accessible name equals the visible label; a session without `schemaVersion`, round, mode or claims has `canContinue: true` and opens; after a remount the row offers Continue | `rows`, `actions`, `live` | actions, fake |
| 12b | Label for 24 min 59 s, exactly 1 min, 59 s and 1 s; it counts down; at zero Continue goes without a list read; focus moves to the release 1 button only if Continue had it; an open confirmation stays and Cancel returns to the release 1 button | `texts`, `rows` | timers |
| 12c | Turns in order, blank answers left out; the Interview tab opens at the open question with an empty box that has focus; document unchanged (role, difficulty, round) | `actions`, `live` | fake; actions |
| 12d | After Continue: an answer is sent with the right index; End, time up and the leave question work; an interview without the start marker that is ended live is not excluded from "Job ready" | `live`, `actions` | actions, fake |
| 12e | Success with limit and cap mocks that refuse: no AI, unchanged | `actions` | guard |
| 12f, 15d | `canContinue` false and `NOT_CONTINUABLE` for practice (also with `roundsPractice` off) and for `maxTurns` answered; true at `maxTurns` with the last question open and below `maxTurns` with it answered; exact texts; the row loses Continue and keeps the release 1 button | `actions`, `rows` | fake, flags |
| 12g | No Continue in any row while an interview is starting, open, or open with time up; back after leaving it and after it was finished elsewhere | `live` | actions |
| 12h | "Opening..."; a double click, another row and the release 1 button start nothing; a refused and a rejected request show the text and keep Continue; Start by click and Enter does nothing while opening, Continue does nothing while starting; a report opened meanwhile stays; after leaving the page the reply starts no request | `rows`, `live` | actions (held promise) |
| 13 | The note shows after Continue, not after Start, and is gone after "Back to setup" | `live` | actions |
| 13a | Device clock 5 hours ahead and 5 hours behind: same label, countdown and confirmation as with a right clock. Time jumps 10 minutes with one timer tick (sleep): the label and the countdown drop by 10 minutes. A reply that was held for 40 seconds does not shorten the countdown | `rows`, `live` | timers |
| 13b | Left of 0 when the list arrives: only the release 1 button, no confirmation | `rows` | actions |
| 13c | Time up at the server: `TIME_UP`, both texts, no AI, unchanged; the interview does not open, Continue goes, focus on the release 1 button | `actions`, `texts`, `rows` | fake |
| 13d | Time ends with the interview open, in the 14c state, and during a fetch: one `endInterviewEarly`; a late question is neither shown nor spoken. A fetch that runs does not stop time up on the server | `live`, `actions` | timers |
| 14 | Opening with an answered last question shows all answers, the loading text, "N answered", no answer box and no typing dots, and sends one resend with the saved text and index; the question then appears, the box has focus | `live` | actions |
| 14a | One `enforceAiUse` per started fetch, also for a second one after a failure; it is called after the claim is stored | `actions` | guard, fake |
| 14b | Two and five simultaneous requests: one generator call, one limit call, one question; losers get 14c. After a limit, cap, AI failure, report-type reply and failed append the claim is gone and the next request asks again. A question stored between the read and the claim is returned with no AI. Scoring that starts before the claim gives `SCORING_IN_PROGRESS` with no AI | `store`, `actions`, `finish` | fake, generator (held promise) |
| 14b | `claimQuestion` refused: wrong index, open question, finished, other user, live scoring claim. The token is checked by append and release; `saveAnswer`, `storeReport` and append remove the claim; a failing release does not throw | `store` | fake |
| 14c | Exact reply; both buttons, answers stay; "Try again" with the question stored: no AI. Moved further: `turns` has everything without levels or scores, `question` is the older one; the page shows all turns and an empty box; if the last one is answered it loads again. Not moved further: no `turns` | `actions`, `live` | fake; actions |
| 14d | A fetch that never ends: refused just before 2 minutes, claimed at 2 minutes. The late first one then stores and releases nothing. Without a second fetch its question is stored. `deadlineAt` is claim time + 45 s | `store`, `actions` | timers |
| 14d | `maxDuration` is below `QUESTION_LEASE_MS` | `layout.test.tsx` | - |
| 14e | Limit, cap and other failure after Continue: the R1-5 texts and buttons, answers stay | `live` | actions |
| 14f | An empty CV text: Continue and the fetch work | `actions` | generator |
| 14g | The 14c reply has code `QUESTION_FAILED`, `success: false`, `error`, `stage` and `answerSaved`; `liveNoticeFor` gives both buttons | `actions`, `liveNotice.test.ts` | - |
| 15, 15a | An answer saved after the list was read is in the reply; an answer from the second page is refused with R1-8a and overwrites nothing | `actions` | fake |
| 15b | Live scoring claim: text, unchanged, Continue stays; works again once the claim is released or expired | `actions`, `rows` | fake |
| 15c | Finished: text stays beside the score after the refresh, focus on the slot; closed without answers: `MESSAGES.closed` and "Ended - no answers"; no AI | `actions`, `rows` | fake |
| 16 | Another user's, unknown, malformed and non-string ids: "Interview not found", nothing written, no AI; signed out refused and the list not read again. The keys of the reply are exactly `success`, `turns`, `remainingMs`, and of a turn `question`, `answer`, from a document with CV text, levels, scores and feedback | `actions`, `rows` | fake, auth |
| 17, 17a | Flag off or missing: no Continue in any row; the open interview keeps working; the action still answers. Label and FEATURE_FLAGS.md name continuing | `rows`, `live`, `actions`, `featureFlags.finishRecovery.test.ts` | flags |
| 17b | No flag read in the action; nothing to migrate | `actions` | flags |
| UX | Only the open question is spoken, once; none is spoken while loading; "Replay question" is disabled until a question is open; `tts.prime` runs in the click; leftovers of an earlier interview are gone | `page.video.test.tsx`, `InterviewVideoPanel.test.tsx`, `live` | tts |

Also: `submitInterviewAnswer.length`, `retryInterviewAnswer.length` and `endInterviewEarly.length` are unchanged, and all release 1 tests pass. The only release 1 expectations that change are R1-8f (two submits at once), the row time source, and the header text without an open question.

## Database check (C2)
A throwaway MongoDB outside the repo, for example `mongodb-memory-server` in a temporary directory, with the real store functions and no AI keys:
1. 20 simultaneous `claimQuestion` calls on a document without the field: one wins.
2. A claim just under 2 minutes old is not replaced; one of 2 minutes is.
3. `appendNextQuestion` with a replaced token changes nothing; with the current token it adds one question and removes the claim, also with the practice fields.
4. 20 rounds of simultaneous `claimQuestion` and `claimScoring`: `claimScoring` always succeeds, and `storeReport` then removes both claims.
5. 20 rounds of simultaneous `appendNextQuestion` and `storeReport`: the interview is finished, with the question or without it, and no claim is left.

## Browser check (C2)
Production build, throwaway database, dummy AI keys, and the AI stand-in of release 1 (`NODE_OPTIONS=--require`, outside the repo). At 375, 640, 768 and 1280 px, once by keyboard only.
1. Answer two questions, reload, Continue, answer one more, end; the report has three answers.
2. Continue in a second browser and answer there; send in the first; then finish in both.
3. Make the stand-in hang, reload, Continue: the 14c message, "Try again", and a new fetch after 2 minutes. Make it fail once, then succeed.
4. Set the device clock 3 hours ahead, then behind, and reload: the label and the countdown stay right.
5. Shorten the interview in the database (move `createdAt` back) so that time ends in the list, during "Opening...", and in the open interview.
6. Double-click Continue; open a finished report while it loads; press Start while it loads.
7. With a screen reader: the countdown is not read while focus is elsewhere; the answer box reads the clock note and the current question.

## What was run (C1, C2)
- **C1, done:** `npx tsc --noEmit`, the full Jest suite in two shards (4944 passed) and the production build.
- **C2, done on a stand-in.** The scope of C2 was set to what this environment allows; the rest is listed under "Still open".
  - *Database check:* items 1 to 5 pass with the real store functions, but on an in-memory server that speaks the MongoDB protocol, not on MongoDB itself.
  - *Browser check:* items 1 to 6 pass in Chrome on the production build with that database and an AI stand-in; the device clock was set 5 hours off instead of 3. Layout was checked at 375, 640, 768 and 1280 px. The keyboard check was done at desktop width only.
  - *Opening position:* the countdown and the clock note are in view after Continue at 375x812, 768x1024 and 1280x850, checked in Chrome after the last page change; the other browser items were run before it.
- **Still open:** the database check on a real MongoDB; item 7 (screen reader). Not covered either: a real phone, other browsers, a working camera, real AI services.
