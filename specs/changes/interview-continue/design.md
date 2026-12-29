# Design: interview-continue

## UX

The shared rules, row layout, inline confirmation, live page and leaving rules of `specs/changes/interview-finish-recovery/design.md` still apply; only additions are listed. Numbers in brackets are criteria of `proposal.md`, which holds the message text. Text marked **new** is not in the proposal. No new component.

### Continue button in a row
```
Phone                                   md and wider
| Backend Engineer                   |  | Backend Engineer                       Not finished   |
| Medium - 30 min - 3 May            |  | Medium - 30 min - 3 May  [Continue (24 ..)] [Get ...] |
| Not finished                       |  | message slot, full width                              |
| [Continue (24 min left)]           |
| [Get feedback on your 4 answers]   |
| message slot                       |
```
- `BTN.primary`, first in the DOM and on screen. The release 1 button keeps its style and wording. On phones both are full width.
- Two buttons leave too little room for the role at `sm`. Rows with Continue therefore go side by side from `md`; other rows keep `sm`.
- **No live region for the countdown.** The accessible name is the visible label, with no `aria-label`, so it always contains what is on screen (WCAG 2.5.3). The role and date line is its `aria-describedby`.
- Continue asks no confirmation. Pressing it closes an open confirmation and clears old row messages.

| State | Continue | Message in the row slot | Focus |
|---|---|---|---|
| Idle, time left | "Continue (M min left)" | - | - |
| Opening | "Opening...", `aria-disabled`; stays until the reply, also past zero | - | Stays on it |
| Another row, or this row's other button, is pending | `aria-disabled`, label keeps counting | - | Unchanged |
| An interview is open or starting (12g) | Not shown | - | - |
| Confirmation open in this row | Replaced with the other button | - | "Cancel" |
| Time reaches zero | Removed | None | Only if Continue had it: release 1 button |
| Zero with the confirmation open | Not back after "Cancel" | None | Unchanged; "Cancel" returns to the release 1 button |
| Could not open (12h), scoring elsewhere (15b) | Stays | 12h or 15b | Stays on it |
| Time up (13c), maximum or practice (15d) | Removed | 13c or 15d | Release 1 button |
| Finished elsewhere (15c) | Removed, score shown | 15c, also although the row now has a score | Slot |
| Closed elsewhere without answers (15c) | Removed, "Ended - no answers" | Existing `MESSAGES.closed`, since there is no report to open | Slot |

- Move focus after a reply only if it is still in that row or nowhere (release 1's `focusIsHere`).
- "No button starts a second request" (12h) covers Continue, feedback and close buttons. Finished rows can still be opened; if a report is opened first, it stays and Continue goes back to idle.
- While Continue loads, "Start interview" is `aria-disabled` with `opacity-50` and also ignores Enter in the form. Its label does not change.

### Opening the interview
- Switch to the Interview tab, also if the user went to another tab meanwhile. Clear what an earlier interview or the setup page left behind: messages, "Time's up", typed answer, practice panel and "Using uploaded file".
- **Clock note (13):** its own line directly under the header bar that holds the countdown, `px-5 pt-3 text-xs text-slate-300`, at all widths (the bar has no room on phones). It stays until the interview ends and is not a live region.
- **Page position:** the top of the interview card, just below the sticky navigation, so the countdown and the clock note are visible. Focus on opening (answer box, or slot when the question is missing) does not scroll the page; on a phone the box can therefore be below the view until the user types or scrolls. Later focus moves scroll as usual.
- **Focus:** the answer box, as after "Start interview". In a continued interview the box is `aria-describedby` the clock note and the current question, because a log that appears already filled is not read out.
- **Scroll:** jump the conversation to its end without animation, so the current question shows directly above the answer area. Later messages scroll as today. Give the log `tabIndex={0}` and the usual focus ring, so earlier answers can be scrolled with the keyboard.
- **Voice and camera:** call `tts.prime()` in the Continue click before any `await`, as "Start interview" does. Speak only the current unanswered question, once, unless muted; never earlier or answered ones. The camera starts when the interview opens, not on the click.

### Missing question
| State | Conversation | Slot and buttons | Focus |
|---|---|---|---|
| Loading, after Continue or "Try again" | All saved answers, no typing dots | "Getting your next question..." (**new**); no answer form; "End interview" inactive | Slot |
| Arrived | Question added, read by the log, spoken | Empty; answer form appears | Answer box |
| Being prepared elsewhere (14c) | All answers stay | 14c message; "Try again" primary, feedback button outline | Slot |
| "Try again" after the interview moved on (14c) | Replaced by all saved turns, jump to the end | Empty; answer form with an empty box. If again no question is open: back to Loading | Answer box, or slot |
| Refused or failed (14e) | All answers stay | As release 1 (5a, 5b, 5c) | Slot |
| Time runs out in any of these (13d) | All answers stay | Release 1 scoring; a late question is neither shown as open nor spoken | Slot |

- While no question is open, the header reads "N answered" (**new**) instead of "Question N", which would name an answered question as the current one. This also applies to release 1's blocked states.
- "Replay question" is disabled until a question is open; otherwise it could repeat one from an earlier interview.
- The page does not retry by itself. "Get feedback on your N answers" confirms first, as in release 1. An open confirmation there closes when time is up, because scoring starts by itself.

### Checks
Check at 375, 640, 768 and 1280 px, by keyboard only, and with one screen reader: the countdown must never be read out while focus is elsewhere. Some screen readers may read the changed name of the button that has focus, at most once a minute; that is accepted.

# Technical design

## Approach
Continue is one read-only server action, `continueInterview(sessionId)`. It returns the saved questions and answers and the time left, and the page opens its normal live view with them. From there every existing action, message and rule of release 1 applies unchanged.

A missing next question uses the existing resend: the page calls `submitInterviewAnswer` with the saved text and its index, as "Try again" already does. The only new write is a **question claim** on the session document. `askNextQuestion` takes it in one atomic update before the daily limit is counted, so one fetch runs per question whichever way it was requested. It works like the scoring claim: a token, a 2 minute lease, and every later write checks the token.

Time left is always a duration computed by the server. The page adds it to its own clock when the reply arrives, so only elapsed time is measured on the device.

**Rejected:**
- *Fetch the missing question inside `continueInterview`.* The interview could not open until the AI replied, a limit would block it (12e), and there would be a second path to the AI.
- *One claim for scoring and questions.* A running fetch would then block "End interview" and time up for up to 2 minutes.
- *Send the deadline as a date.* The page would compare it with a device clock that may be wrong (13a).

## Data model
No migration and no new index. One optional field:
```ts
// lib/interview/store.ts, InterviewSessionDoc
/** Present while the question after the last answer is being fetched. */
questionClaim?: { token: string; startedAt: Date };
```
It has no turn index: it can only be taken when the last question is answered, and both writes that move the interview on remove it.

`finishConfig.ts`: `QUESTION_LEASE_MS = 120_000`, "a question claim older than this no longer counts". A fetch is stopped after `AI_DEADLINE_MS` (45 s) and the platform ends the request at 60 s, so a fetch never outlives its lease.

## Contracts: store (`lib/interview/store.ts`)
`...own`, `ANSWERED` and `noLiveClaim` exist already.

| Function | Filter | Update | Returns |
|---|---|---|---|
| **new** `claimQuestion({userId, sessionId, turnIndex: i, token, now})` | `...own`, `turns: {$size: i+1}`, `turns.i.answer: ANSWERED`, `noLiveClaim(now)`, `"questionClaim.startedAt": {$not: {$gt: now - QUESTION_LEASE_MS}}` | `$set questionClaim: {token, startedAt: now}` | document after, or null |
| **new** `releaseQuestion({userId, sessionId, token})` | `...own`, `questionClaim.token: token` | `$unset questionClaim` | void; logs, never throws |
| `appendNextQuestion` | adds `questionClaim.token: token` (new required input `token`) | adds `$unset questionClaim` | as today |
| `saveAnswer` | as today | also `$unset questionClaim` | as today |
| `storeReport` | as today | also `$unset questionClaim` | as today |

- `$not: {$gt}` also matches a missing field and avoids a second `$or` in the filter. `fakeSessions.ts` needs the `$gt` operator (dates only).
- `claimScoring`, `closeWithoutAnswers` and `saveRetry` ignore the question claim.
- **new** `remainingMs(doc, now = Date.now()): number` is `max(0, createdAt + duration - now)`. `isInterviewTimeUp` becomes `remainingMs(doc) === 0`, so both always agree.

## Contracts: actions (`app/interview-actions.ts`)
Names, files and parameter counts of the existing actions stay.
```ts
export type ContinueInterviewResult =
  | {
      success: true;
      /** In order. `answer` is left out when blank. Only the last one can be open. */
      turns: SavedTurn[];
      /** Server's time left, > 0. */
      remainingMs: number;
    }
  | InterviewFailure;
export async function continueInterview(sessionId: string): Promise<ContinueInterviewResult>;

// types/interview.ts
export interface SavedTurn { question: string; answer?: string }
// InterviewFailureCode: + "NOT_CONTINUABLE" | "OPEN_FAILED"

// InterviewSummary, both required
/** Server's time left when the list was read; 0 when finished. */
remainingMs: number;
/** Unfinished, real, and a question is open or can still be asked. Does not look at the time. */
canContinue: boolean;

// InterviewStepResult, done: false
/** Set when the interview has moved past `question`: everything that is saved now. */
turns?: SavedTurn[];
```
Role, difficulty and round are not returned, because the live page shows none of them in a real interview. They stay on the session.

### `continueInterview`
One `getInterviewSession`, no write, no AI, limit, budget or flag check. First match wins; every failure after the read except "finished with a report" carries `answeredCount`.

| State | Code | Text |
|---|---|---|
| Signed out | `UNAUTHORIZED` | "Unauthorized" |
| Malformed, unknown or another user's id | `NOT_FOUND` | `MESSAGES.notFound` |
| Completed with a report | `ALREADY_FINISHED` | `MESSAGES.alreadyFinishedClose` |
| Completed without one | `ALREADY_FINISHED`, `answeredCount: 0` | `MESSAGES.closed` |
| Stored mode is practice (`normalizeSessionSettings`, not the rounds flag) | `NOT_CONTINUABLE` | `MESSAGES.practiceNotContinued` |
| `hasLiveClaim` | `SCORING_IN_PROGRESS` | `MESSAGES.scoringInProgress` |
| `remainingMs` is 0 | `TIME_UP` | `timeUpForInterview(n)` |
| `turns.length >= maxTurns` and the last one is answered | `NOT_CONTINUABLE` | `noMoreQuestions(n)` |
| Exception | `OPEN_FAILED` | `MESSAGES.openFailed`; log ids only |

`canContinue` uses the same helper for the last rule. A running question fetch does not stop Continue: the page opens and its request gets the 14c reply.

### `askNextQuestion(userId, doc, turnIndex)`
1. Read the settings as today.
2. `claimQuestion` with `randomUUID()` and `now`. Null: go to "Not ours".
3. **Use the returned document from here.** `enforceAiUse`, then `generateInterviewTurn` with `deadlineAt = now + AI_DEADLINE_MS`, counted from the claim.
4. `appendNextQuestion` with the token. Stored: reply as today. Refused: go to "Not ours".
5. Every other end after step 2 (limit, cap, AI failure, a reply that is no question, an exception, also one from the claim itself) awaits `releaseQuestion` before replying, so "Try again" works at once. Codes and texts stay.

**Not ours:** read the session again. First match wins:

| State | Result |
|---|---|
| Not found | `NOT_FOUND` |
| Completed | The stored report (`done: true`), or `ALREADY_FINISHED` |
| The next question exists | `storedStep` |
| Live scoring claim | `SCORING_IN_PROGRESS`, `stage: "scoring"`, `answerSaved` |
| Anything else | `QUESTION_FAILED`, `MESSAGES.questionPending`, `stage: "question"`, `answerSaved` |

The middle three rows are what `explainRefusedAnswer` already does for the same answer; share one helper. The existing code `QUESTION_FAILED` gives earlier pages "Try again" and the feedback button (14g).

### `storedStep`
`question` stays the one after `turnIndex`. When that question is already answered, add `turns` with everything saved (`toSavedTurns(doc)`, shared with Continue). `nextLevel` (adaptive practice only) comes from the last turn, which is the same turn unless the interview moved further. A page loaded before this release ignores `turns` and behaves as in release 1: an answer to the older question is refused with R1-8a.

### Races

| Race | Outcome |
|---|---|
| Question stored between the read in `explainRefusedAnswer` and the claim | The size filter refuses the claim; the stored question is returned, no AI call |
| Two requests at once (R1-8f) | One claims. The other gets 14c, or the question if it is already stored |
| Scoring starts after the answer is saved, before the claim | Claim refused, `SCORING_IN_PROGRESS`, no AI call |
| Finishing while a fetch runs | Allowed. The report covers the answered turns of the scoring claim |
| Question arrives while scoring runs | Stored. The report does not change, and if scoring fails the interview goes on without another fetch |
| Question arrives after the finish | Refused by `status`; the report is returned (R1-7c) |
| Stopped fetch returns after its lease, a new one runs | The token differs: it can neither store nor release. It gets 14c, or the new question |
| Same, but no new one was started | Its question is stored; nothing was fetched twice |
| Release fails, or the server stops | The claim expires after 2 minutes (14d) |
| Time up or `maxTurns` during a resend | `submitInterviewAnswer` finishes before `askNextQuestion`, whatever the claim says |

## Texts (`lib/interview/messages.ts`)
```ts
continueLabel(leftMs: number): string       // 12, 12b: floor to minutes; under 60_000 "less than 1 min left"
timeUpForInterview(n: number): string       // 13c, also n = 0
noMoreQuestions(n: number): string          // 15d
MESSAGES: + opening "Opening..." /*12h*/, openFailed /*12h*/, clockKeptRunning /*13*/, questionPending /*14c*/,
  gettingQuestion "Getting your next question..." /*UX*/, practiceNotContinued /*15d*/
```

## Page

### Time left
- **Anchor at receipt with `Date.now()`:** `endsAt = Date.now() + remainingMs`, read directly after the `await`.
- *Not request start:* Next runs the server actions of a page one after another (checked in 15.5), so a request can wait behind a scoring call and the countdown would be up to 45 seconds short. Receipt is late only by the way back, well within 5 seconds.
- *Not `performance.now()`:* it may stop while the device sleeps. `Date.now()` does not, and a constant error cancels out.
- **Live page:** `setDeadline(Date.now() + remainingMs)`; the existing tick does the rest. Start keeps its own calculation.
- **List:** `refreshPast` stores the rows with `receivedAt`, passed to `PastInterviews`. Left = `remainingMs - max(0, now - receivedAt)`. `createdAt` is used only to show the date.
- **Nothing depends on both clocks agreeing.** Page zero first: `endInterviewEarly` never checks the time, and a row only loses Continue and the question R1-2a. Server zero first: Continue gives 13c, and a sent answer is saved and finishes the interview.

### `PastInterviews.tsx`
New props:
```ts
receivedAt: number;
/** No interview is open or starting in this page (12g). */
continueOn: boolean;
/** Resolves to the failure to show, or null when it opened or no longer matters. Never rejects. */
onContinue: (id: string) => Promise<InterviewFailure | null>;
```
- Shown when `recoverable && continueOn && canContinue && (left > 0 || its Continue is pending)`. `recoverable` includes the flag.
- `now` is state, set by a 1 second interval that runs only while a visible row can count down, and once when it starts. In the tick: if a Continue button that has focus reaches zero, set focus to the release 1 button.
- `handleClick` of the release 1 button computes left with a fresh `Date.now()`.
- `pendingId` becomes `{ id, action: "finish" | "continue" }`, so "Preparing your feedback..." shows only for finishing. `busyRef` stays the one lock for all three buttons.
- A second ref map for Continue. `FocusTarget.to` gets `"continue"`, which falls back to the release 1 button, then to the slot. That covers the whole focus column of the UX table.
- After a failure, same order as `run`: learn, notice, refresh (not for `UNAUTHORIZED`), then pending off and focus if still here.

| Code | `learn` (new fields of `Known`) |
|---|---|
| `TIME_UP` | `remainingMs: 0` |
| `NOT_CONTINUABLE` | `canContinue: false` |
| `ALREADY_FINISHED` | `status: "completed"`, `endedWithoutAnswers: true` when `answeredCount` is 0; the score comes with the refreshed list |
| any with `answeredCount` | as today |

- Continue notices use `untilReport: code !== "ALREADY_FINISHED"`, so 15c stays beside the score.

### `MockInterviewApp.tsx`
- **One lock:** `enteringRef` (a ref, set at once) is held by `handleStart` and `openInterview`; each returns at once when it is taken. State `opening` drives the inactive Start button. `continueOn = !starting && openSessionId === null`; it stays true while opening, so the row can show "Opening...".
- **`openInterview(id)`** (`onContinue`): take the lock; `tts.prime()` if video is on; call the action, a rejected request counts as `OPEN_FAILED`; free the lock. Failure: return it. If a report is on screen (`screenRef.current.detail`, or phase "feedback"): return null and change nothing. Otherwise `clearLiveState`, clear `startInfo` and the setup messages, set session id, turns, deadline, `continued: true` and the default real-mode settings, phase and tab "interview", and refresh the list.
- **`continued`** shows the clock note directly under the header bar and the description of the answer box. Start and `resetToSetup` set it to false.
- **Fetching a missing question:** opening with an answered last turn sets `fetchNext`; an effect clears it and calls the resend, unless `busyRef` is set. An effect, because it sees the new turns and does not run after the page was left, so leaving during "Opening..." makes no AI call.
- **`sendAnswer(id, text, resend?: boolean)`:** a resend shows `gettingQuestion` as slot text, removed when the reply is in, because slot text wins over a notice. Its fallback failure is `QUESTION_FAILED`, `stage: "question"`, `answerSaved`, `questionFailed()`.
- **`result.turns` present:** replace the turns, clear the practice panel, set the level from `nextLevel`, jump to the end; if the last one is answered, set `fetchNext`.
- **Time ran out during the request** (`finishWhenIdleRef`): do not add an open question to the screen (13d). `endRequest` then finishes as today.
- **Current question:** speak only a last turn without an answer. Add `sessionId` to the keys of the speak and focus effects, because an interview can be continued from the page of one that was finished elsewhere.
- **Header:** "Question N" when `questionOpen`, else "N answered". Typing dots only when `questionOpen`. `InterviewVideoPanel` gets `canReplay: boolean`, passed `questionOpen`.
- **Log:** `tabIndex={0}` with the focus ring; a `jumpRef` makes the next scroll use `behavior: "auto"`.
- `LiveSlot`, `liveNotice`, `LeaveGuard` and `MessageSlot` need no change.

## Flag
No new flag. The label becomes "Finish or continue interrupted interviews" in `lib/admin/flagMeta.ts` (the admin page shows the label; there is no description field), and FEATURE_FLAGS.md names the Continue button. `continueInterview` does not check the flag, like the two Report tab actions (17a).

## Impacted Files
| File | Change | Group |
| ---- | ------ | ----- |
| `types/interview.ts`, `lib/interview/finishConfig.ts`, `messages.ts`, `store.ts`, `sessionView.ts` (`toSavedTurns`) | modify | A |
| `app/interview-actions.ts` | modify | A |
| `lib/interview/__testutils__/fakeSessions.ts` | modify: `$gt` | A |
| `lib/admin/flagMeta.ts`, `FEATURE_FLAGS.md`, `MOCK_INTERVIEW_SETUP.md` | modify | A |
| `specs/changes/java-common-flag/roadmap.md` | modify: `java-roadmap.test.ts` requires every action to be listed | A |
| `app/__tests__/interview-actions.continue.test.ts` | add | A |
| `app/__tests__/interview-actions.finish.test.ts` | modify: R1-8f | A |
| `lib/interview/__tests__/store.finish.test.ts`, `messages.test.ts`, `app/mock-interview/__tests__/layout.test.tsx`, `lib/__tests__/featureFlags.finishRecovery.test.ts` | modify | A |
| `app/mock-interview/PastInterviews.tsx`, `MockInterviewApp.tsx`, `InterviewVideoPanel.tsx` | modify | B |
| `app/mock-interview/__tests__/page.continue.test.tsx` | add | B |
| `app/mock-interview/__tests__/PastInterviews.test.tsx`, `InterviewVideoPanel.test.tsx`, `liveNotice.test.ts`, `page.recovery.test.tsx`, `page.video.test.tsx` | modify | B |

Checked, no change: the other suites that call `submitInterviewAnswer` (they use the fake), `finish.ts`, `generator.ts`, `rounds.ts`, `app/api/interview/start/route.ts`, `lib/export/data.ts` (it picks its fields), `lib/db/indexes.ts`.

## Commands
As in CLAUDE.md: `npx tsc --noEmit`, `npm test -- <files>`, `npm run build`. No linter. Not run for this design.

## Risks
- **Device clock changed while the page is open** (by hand, or corrected after sleep) moves the countdown, as it does for any interview today. Moved forward, the page may end the interview early; all answers are kept and scored. A constant error, also across sleep, has no effect.
- **During the rollout** an older server version fetches and stores a question without a claim, so two fetches are possible. No answer is lost and at most one question is stored. A list served by the older version has no `remainingMs`: Continue is not shown and the row does not ask for confirmation until the list is read again.
- **Rollback** needs no data change. A leftover `questionClaim` is ignored by the earlier version.
- **Requests of one page wait for each other,** so "Opening..." can last as long as an AI request that is still running in the same page, such as a learning plan.
- **The claim filter** (`$not` with `$gt` on a missing field, simultaneous claims) is checked against an in-memory stand-in that speaks the MongoDB protocol, not against MongoDB itself (test.md, "Still open").

## Deviations
Page:
- `openInterview` also returns null, and changes nothing, when the page was left during "Opening...". Otherwise the row would read the list again for a page that is gone.
- The end of `openInterview` and a reply with `turns` share one small helper, `showSavedTurns`. When time ran out during the request, it gets the answered turns only.
- `sendAnswer` checks `busyRef` itself, so the effect and "Try again" need no check of their own.
- The focus ring of the log is drawn inside (`ring-inset`), because the card around it cuts off anything outside.
