# Test Plan: interview-finish-recovery

Write the failing test first for each task. No test calls a real service. "Fake" = `lib/interview/__testutils__/fakeSessions.ts`, which applies filters, so a refused write is really refused.

Files: `store` = `lib/interview/__tests__/store.finish.test.ts`, `finish` = `lib/interview/__tests__/finish.test.ts`, `actions` = `app/__tests__/interview-actions.finish.test.ts` (all new, with the fake). `rows` = `PastInterviews.test.tsx`, `live` = `page.recovery.test.tsx`, `notice` = `liveNotice.test.ts`, `leave` = `LeaveGuard.test.tsx` (new, in `app/mock-interview/__tests__`).

## Coverage Map
| # | Behaviour to assert | Test file | Mocks |
| - | ------------------- | --------- | ----- |
| 1, 1a | Summary has `answeredCount` (blank answers ignored) and no answer, question or CV text; label for 1 and 4; a document without any new field gets a button, also after its time | `actions`, `rows` | fake; actions |
| 1b | With `roundsPractice` off, a finished practice session keeps `mode: "practice"` and its answer scores are saved as practice | `finish` | generator, budget |
| 1c | The open interview shows "In progress" without a button; after leaving it the list is read again | `rows`, `live` | actions |
| 2 | Only answered turns reach the generator; result has the detail; the detail view opens with the report link and focus on its heading | `finish`, `rows` | generator |
| 2a, 2b | Confirmation only while time remains; Cancel and Escape call nothing and return focus; pending text and `aria-disabled`; a second click and other rows do nothing | `rows` | actions, timers |
| 2c | An empty CV text still gives a report | `finish` | generator |
| 3, 3a | Close makes no AI, limit or budget call and stores no feedback; row and message change | `actions`, `rows` | fake |
| 3b | An answer saved before the close wins: `ANSWERS_APPEARED`, still unfinished, feedback button; a failing write gives the close text | `store`, `actions`, `rows` | fake |
| 4, 4a | Recovery, End, time up and last answer all succeed while the limit refuses; `enforceAiUse` is not called for attempts 1 to 3; the next question still counts | `finish`, `actions` | guard, generator |
| 4b | The attempt is stored before the generator runs; it stays after a failure or a crash; main service then backup is one attempt; cap, unreadable spend and finished use none | `finish` | generator, budget |
| 4c | Third failure gives the 4c text; the fourth try calls `enforceAiUse` once; admins pass uncounted | `finish` | guard |
| 4d | Limit on the fourth try gives the 4d text, the claim is gone and the attempt count unchanged | `finish` | guard |
| 4e | One provider over the cap: only the other is used. Spend or cap read fails, or spend is not a number: not confirmed. Mixed cases. Other callers keep today's result on a failed read | `lib/ai/__tests__/budget.confirmed.test.ts` | mongodb |
| 4e | Only the given providers are called; cost recorded once per reply | `lib/interview/__tests__/generator.final.test.ts` | fetch, openai, spend |
| 5 | The answer is stored before the limit, budget and generator calls | `actions` | fake, guard |
| 5a, 5b, 5c | Exact text, code, `stage`, `answerSaved`, `answeredCount`; form replaced; buttons as in the table; "Try again" sends the same text and index and stores nothing new | `actions`, `notice`, `live` | generator, guard |
| 5d | Refused retry leaves answer, feedback and best score unchanged; text stays in the box | `actions`, `live` | guard |
| 6, 6a, 6b, 6d | After each failure type the turns are identical, status unfinished, no feedback; then a success stores the report; no message contains a provider, key or setting name, even when the exception does | `finish`, `actions` | generator, budget |
| 6c | Refused: non-JSON, question reply, blank or missing summary, score missing, null, `""`, `true`, 0, 11, NaN. Accepted: 1, 10, `"7"`, fenced JSON. An unusable first reply tries the backup | `generator.final.test.ts` | fetch, openai |
| 6e | Every row of the `liveNoticeFor` table; time up hides the form and offers "Back to setup" | `notice`, `live` | actions |
| 7, 7c | Two simultaneous finishes: one generator call, one stored report, side effects once; a refused `storeReport` runs none; a later finish does not overwrite | `finish` | generator (held promise) |
| 7a | Finished session returns the stored report with no AI, limit or budget call | `finish`, `actions` | generator |
| 7b | Live claim: 7b text, no request. Claim at 2 minutes can be replaced, just before it cannot. The request stops at the deadline, including a stalled body; backup gets the remaining time; Groq has no client retries | `store`, `finish`, `generator.final.test.ts` | timers, fetch |
| 7b | `maxDuration` is 60, above the deadline and below the lease | `layout.test.tsx` | existing |
| 7c | A question arriving after the finish is not added; submit returns the stored report | `actions` | generator (held promise) |
| 7d | An answer saved between read and claim is in the report; time ending during a send waits for the reply and does not call End after `done` | `finish`, `live` | timers |
| 8, 8a | Wrong index, already answered or unknown index changes nothing; text stays; same text again is accepted | `store`, `actions`, `live` | fake |
| 8b, 8c | Finished and live-claim texts; after a failed scoring the answer is accepted; the same text on a finished interview gives the report | `actions` | fake |
| 8d | Retry changes only its own turn, only while unfinished; two retries at once: one wins | `store`, `actions` | fake |
| 8e | Call with a plain string: saved when the question is open, otherwise `{ success: false, error }`. `submitInterviewAnswer.length` and `retryInterviewAnswer.length` are 2, `endInterviewEarly.length` is 1 | `actions` | fake |
| 8f | Two submits of the same text at once give one next question, returned to both | `actions` | generator (held promise) |
| 9a, 9b | New sessions carry the marker; excluded only for no marker and Report tab; End, time up and last answer are not excluded | `store`, `finish` | fake |
| 9c, 9e | Verdict, snapshot counts, question count and skills skip it; trend, topics, learning plan and home numbers keep it; documents without the field count as before | `practiceExclusion.test.ts`, `answerScoreStore.test.ts`, `homeSummary.test.ts` | mongodb |
| 9d | Note in detail, feedback and printable report, only when excluded | `rows`, `live`, `app/reports/__tests__/pages.test.tsx`, `lib/export/__tests__` | actions |
| 10 | Another user's, unknown, malformed and non-string ids: "Interview not found", nothing written, no AI call, for all five actions; signed out refused | `actions` | fake, auth |
| 11a | Dialog before navigation for links, mobile menu and both sign-out buttons; Stay keeps text and session; Leave navigates or signs out once, without the browser dialog | `leave`, `Navigation.test.tsx`, `ConfirmDialog.test.tsx` | next/navigation, next-auth |
| 11b, 11d | `beforeunload` is prevented only while active; no dialog before start, after finish, after time up, on tab change, modified clicks, new tabs, downloads or the same page | `leave` | - |
| 11c | Manual check only | - | - |
| F1 | On by default, off for "false", admin label and need, documented | `lib/__tests__/featureFlags.finishRecovery.test.ts`, `flagMeta.test.ts` | env |
| F2, F3 | Flag off or missing: rows read "In progress" without buttons, live buttons work, finished reports open; the server action still answers | `rows`, `live`, `actions` | flags |

Also: calls to `generateInterviewTurn` without options send the same requests as before (`generator.test.ts`, daily practice tests unchanged).

## Database check (C2)
A throwaway MongoDB outside the repo, for example `mongodb-memory-server` in a temporary directory, with the real store functions and no AI keys:
1. `appendNextQuestion` on a one-turn session gives two turns, with the practice fields on the first.
2. 20 simultaneous `claimScoring` calls: one wins, `scoringAttempts` is 1.
3. 20 rounds of simultaneous `saveAnswer` and `claimScoring` on a session that already has one answer: the claim's document contains the new answer, or the answer was refused. Never neither.
4. Simultaneous `saveAnswer` and `closeWithoutAnswers`: exactly one wins.
5. A document with none of the new fields can be claimed, stored and closed.

## Browser check (C2)
Production build, throwaway database, dummy AI keys, and a stand-in for the AI service: the provider addresses are fixed in code, so use a preload script outside the repo (`NODE_OPTIONS=--require`) that answers those `fetch` calls. Phone and desktop width, keyboard only once.
1. Answer two questions, reload, finish from the Report tab; reopen the report and its printable page.
2. Two tabs: answer in one, submit in the other; finish in both.
3. Make the stand-in fail, then succeed; make it hang and check that the message arrives before 60 seconds.
4. Leave through the logo, the mobile menu and sign out; Stay, then Leave.
5. Open a report during a live interview and go back: question, text and clock are still there.
