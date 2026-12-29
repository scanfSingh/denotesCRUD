# Design: interview-finish-recovery

## UX

Message text lives in `proposal.md`; numbers in brackets are its criteria. Text marked **new** is not in the proposal.

### Shared rules
- **Existing styles only.** Primary: `bg-purple-600 text-white`. Outline: `border border-purple-500/30 text-purple-300 hover:bg-purple-500/10`. Neutral: `border border-white/[0.15] text-slate-200`. New buttons are `min-h-11 px-4 text-sm font-medium` with `focus-visible:ring-2 focus-visible:ring-purple-500`.
- **Contrast.** New text uses `slate-300` or `slate-400`. Do not copy `slate-500` from the rows: it is 3.97:1 there and fails AA.
- **Message slot.** One always-mounted `role="status"` element with `tabIndex={-1}`, `text-sm text-slate-200`. No `role="alert"`. Clear it when a new try starts, so a repeated message is announced again.
- **Focus.** If the control just used disappears, focus the slot (or the new heading on success). Otherwise leave focus where it is.
- **Pending buttons** use `aria-disabled="true"`, ignore clicks and keep focus; native `disabled` drops it. Style `opacity-50`. Tests assert `aria-disabled`.

### Report tab rows
The first matching line wins. Refresh the list on interview start, when the Report tab opens, and after every finish, close or refusal.

| State | Row text | Controls | Focus / aria |
|---|---|---|---|
| Completed with score | Score | Whole row opens it, as today | As today |
| Closed, no answers | "Ended - no answers" | None | - |
| Open in this page, or flag off | "In progress" | None | - |
| Unfinished, N of 1 or more | "Not finished" | Feedback button (1), outline | `aria-describedby` = role and date text, because labels repeat |
| Unfinished, N of 0 | "Not finished" | "Close interview", neutral | Same |
| Confirming | Unchanged | Confirmation replaces the button | Focus "Cancel" |
| Scoring | "Not finished" | Button with pending text (2b) | Focus the button; the slot also says the pending text |
| Closing | "Not finished" | "Closing..." (**new**) | Focus the button |
| Scoring failed or refused | "Not finished" + message in the row slot | Feedback button again | Focus stays on the button |
| Just closed (3a) | "Ended - no answers" + message | None | Focus the row slot |
| Answers appeared (3b) | "Not finished" + message | Feedback button | Focus the feedback button |

- One request at a time: while one row is pending, recovery buttons in other rows are also `aria-disabled`.
- **Success:** open the detail view and focus its role line (make it an `h2`, `tabIndex={-1}`). If the user has left the Report tab or opened another report, only update the row. "Back" returns focus to that row, or to the Report tab if the row is gone.
- **A report opened during a live interview must not end it.** Today `openDetail` changes `phase` and "Back" calls `resetToSetup`, which drops the session and typed text. Show the detail view independently of the live phase; "Back" then only closes the report.

### Inline confirmation
Reuse the End-interview strip (`role="alertdialog"`, `bg-amber-500/10`, neutral "Cancel", then primary) as one shared component with unique ids. Rows use the question (2a or 3) as the title and no description. Buttons: "Cancel" and "Get feedback" or "Close interview". Focus "Cancel" on open; Escape cancels; cancelling returns focus to the opener. It is not modal. Only one is open at a time. If time runs out while it is open, leave it open. Give the existing End strip the same focus behaviour.

### Row layout
```
Phone                                   sm and wider
+------------------------------------+  +------------------------------------------------+
| Backend Engineer                   |  | Backend Engineer        Not finished           |
| Medium - 30 min - 3 May            |  | Medium - 30 min - 3 May     [slot 2] [Get ...] |
| Not finished                       |  | message slot, full width                       |
| [slot 2] [Get feedback on ...]     |  +------------------------------------------------+
| message slot                       |
+------------------------------------+
```
- The row is a `div`: `flex-col`, then `sm:flex-row sm:items-center`. Role: `min-w-0 break-words`. Confirmation and message span the full width below.
- Actions sit in `flex flex-wrap gap-2`; on phones buttons are full width. The feedback button is outline, which leaves room for a primary button beside it. Do not render an empty placeholder.

### Live interview page
The slot sits between the conversation log and the answer area and replaces the `interviewError` line inside the log, where it can scroll out of view. "Block" means the answer form is removed and buttons sit under the message. When an answer was saved, show it as a sent bubble and clear the box.

| State | Answer area | Buttons | Focus |
|---|---|---|---|
| Daily limit (5a) | Block | Feedback button, primary | Slot |
| Monthly cap (5b) | Block | "Back to setup" | Slot |
| Next question failed (5c) | Block | "Try again" primary, feedback button outline | Slot; the answer box once the question arrives |
| Moved on (8a), scoring elsewhere (8c) | Form stays, text kept | "Submit answer" | Answer box |
| Already finished (8b) | Form stays, text kept, submit off | "Open report" (**new**), "Back to setup" | Slot |
| Scoring runs | Form or panel stays, inactive | Pending text (2b) in the slot instead of typing dots | Slot |
| Scoring failed, question open, time left (4c, 4d, 6a, 6b) | Form stays usable | "Try again" in the slot | Slot |
| Scoring failed, no open question or time up | Block; "Time's up" above the message when it applies | "Try again" | Slot |
| Being prepared elsewhere (7b) | Block | "Try again"; opens the stored report once ready (7a) | Slot |
| Success | Report tab, feedback view | As today | "Interview feedback" heading, `tabIndex={-1}` |

- The feedback button confirms first while time remains, as in a row. "Try again" after a failed scoring does not ask again.
- N is the server's count, not the number of bubbles on screen.
- **Time runs out while an answer is being sent:** wait for that reply, then finish if it did not. Otherwise the page's own scoring makes 8c refuse an answer sent in time.
- After time is up, hide "End interview" and stop the timer pulse. Stop speech whenever the form is removed.

### Practice feedback panel
- **Answer refused or question failed (5a to 5c):** no panel, because feedback and question come from the same call. After a successful "Try again" the panel appears as usual and takes focus.
- **Retry refused or failed (5d, 8a to 8c):** stay in retry mode with the text in the box, the message in the slot and focus in the box. Today the code returns to the panel, and the next retry clears the text. "Back to feedback" restores the earlier feedback and discards the text.
- **"End interview" with the panel open:** both panel buttons are inactive while scoring. On failure with time left, the panel stays, both work again, and the slot sits above it.
- **Time up with the panel open:** on failure keep the feedback readable but hide "Retry this question" and "Next question". The held question is never shown.

### Leaving
- **Active** means: started, not finished, time remaining. After time is up nothing can be lost, so there is no question.
- **Dialog:** reuse `app/admin/components/ConfirmDialog.tsx` with a new optional cancel label. Title "Leave this interview?", the rest of 11a as the description, "Stay" (first focus, also Escape and backdrop) and "Leave".
- **Links:** catch clicks in the capture phase, before `Link` or a menu handler acts. This covers all Navigation links (logo, desktop, profile card, mobile menu, What's new), page links and Enter.
- **Do not ask for:** Ctrl, Cmd, Shift, Alt or middle clicks, `target="_blank"` (report links), downloads, or links to `/mock-interview` itself, which keep the page mounted. Links to other sites get only the browser's dialog.
- **Sign out / Logout:** show the same dialog **before** `signOut` runs. It ends the session first and navigates second, so the browser's dialog alone would come too late.
- **Leave** switches off the browser dialog, then navigates or signs out, so nobody is asked twice.
- **Stay** returns focus to the link or, if its menu has closed, to the answer box, else the slot. If the interview finishes while the dialog is open, close it and focus the report heading.

### "Does not count" note (9d)
Same line in the feedback view and the detail view, directly under the score header and above the summary: `mb-4 text-xs text-slate-300`, plain text, no icon or warning colour. It is read in order after the heading, with no announcement.

### Settled wording
The points raised here were accepted and are in `proposal.md` (3b, 5b, 5d, 6e, 8a, 9d, 11a). "Try again" is therefore not shown for 4d and 6b, and "Back to setup" (neutral) appears wherever the answer area is a block without a next step (5b, or time up with failed scoring). Other new text: "Closing...", "Open report".

---

# Technical design

## Approach
One server function, `finishInterview`, ends every interview: last answer, time up, "End interview" and the Report tab. It claims the scoring on the session document, makes one bounded AI attempt, and stores the result only if the interview is still unfinished and the claim is still its own. Only the caller whose write succeeds runs the side effects (answer scores, CV topic feedback).

All other session writes become single conditional updates too: an answer names its question, a next question is added only after the question it follows, and neither can touch a finished interview. A refused write is explained by reading the document again.

**Rejected:**
- *A separate lock or job collection with a background worker.* More moving parts, and answers and claim would live in two documents, so "no answer lost" would need a transaction.
- *An extra `turnIndex` parameter.* Next.js encodes the number of declared parameters in the action id (checked on 15.5: two parameters give prefix `60`, three give `70`), so pages that are already open could no longer call the action. The second parameter accepts a string or an object instead.

## Data model
No migration and no new index. Every new field is optional; old documents have none of them.

```ts
// lib/interview/store.ts, InterviewSessionDoc
/** Written by createInterviewSession. Missing = started before this release. */
schemaVersion?: number;               // SESSION_SCHEMA_VERSION = 1
/** Present while a scoring attempt runs. */
scoringClaim?: { token: string; startedAt: Date };
/** Final-scoring attempts used. Missing = 0. */
scoringAttempts?: number;
/** Stored with the result; only ever true. */
excludedFromVerdict?: true;

// lib/interview/answerScoreStore.ts, InterviewAnswerScoreDoc
excludedFromVerdict?: true;
```

## Constants
`lib/interview/finishConfig.ts` (no imports):

| Name | Value | Meaning |
|---|---|---|
| `AI_DEADLINE_MS` | 45_000 | Main service and backup together |
| `AI_PRIMARY_MS` | 30_000 | Longest share of the main service when a backup is available; otherwise it gets the full deadline |
| `SCORING_LEASE_MS` | 120_000 | A claim older than this no longer counts |
| `FREE_SCORING_ATTEMPTS` | 3 | Attempts outside the daily limit |

`export const maxDuration = 60` goes in `app/mock-interview/layout.tsx`: `page.tsx` is a client module and cannot carry it, and Next applies a layout's value to the page and its server actions. Keep it a literal; the build reads it statically.

## Contracts: shared types (group A writes, group B reads)
```ts
// types/interview.ts - types only, safe in client code
export type InterviewFailureCode =
  | "UNAUTHORIZED" | "NOT_FOUND" | "EMPTY_ANSWER"
  | "AI_LIMIT_REACHED" | "AI_BUDGET_REACHED"   // same values as today
  | "QUESTION_FAILED"            // 5c
  | "MOVED_ON"                   // 8a
  | "ALREADY_FINISHED"           // 8b
  | "ANSWER_BLOCKED_BY_SCORING"  // 8c: this text was not saved
  | "SCORING_IN_PROGRESS"        // 7b
  | "SCORING_FAILED"             // 4c, 6a
  | "NO_ANSWERS" | "ANSWERS_APPEARED" | "CLOSE_FAILED"   // 3, 3b
  | "TIME_UP" | "NOT_RETRYABLE" | "RETRY_FAILED";        // practice retry

export interface InterviewFailure {
  success: false;
  /** Complete text to show. Old pages read only this. */
  error: string;
  code: InterviewFailureCode;
  /** What was refused; set for AI_LIMIT_REACHED, AI_BUDGET_REACHED, QUESTION_FAILED and SCORING_*. */
  stage?: "question" | "scoring" | "retry";
  /** The answer sent with this request is stored. */
  answerSaved?: true;
  /** N from the server; set whenever stage is "question" or "scoring" and the interview could be read. */
  answeredCount?: number;
}

/** An answer and the 0-based index of the question it was written for. */
export interface AnswerInput { text: string; turnIndex: number }
```

### Actions in `app/interview-actions.ts`
Existing success shapes stay; additions are optional. Do not move or rename these actions, and do not change their number of declared parameters.

```ts
submitInterviewAnswer(sessionId: string, answer: string | AnswerInput): Promise<InterviewStepResult>
// InterviewStepResult: done:false as today
//   | { success: true; done: true; feedback: InterviewFeedback; excludedFromVerdict?: true }
//   | InterviewFailure

retryInterviewAnswer(sessionId: string, answer: string | AnswerInput): Promise<RetryInterviewResult>
// { success: true; feedback; bestScore } as today | InterviewFailure

endInterviewEarly(sessionId: string): Promise<EndInterviewResult>
// | { success: true; feedback: InterviewFeedback; noAnswers?: false; excludedFromVerdict?: true }
// | { success: true; noAnswers: true } | InterviewFailure

/** New. Report tab feedback button only. */
finishPastInterview(sessionId: string): Promise<
  | { success: true; detail: InterviewDetail }   // also when it was already finished (7a)
  | { success: true; noAnswers: true }           // already closed without answers
  | InterviewFailure>

/** New. Report tab "Close interview" only. Never calls the AI. */
closePastInterview(sessionId: string): Promise<{ success: true } | InterviewFailure>

// InterviewSummary: + answeredCount: number   (counted on the server; no answers are sent)
// InterviewDetail (and InterviewDetailView): + excludedFromVerdict?: true
```
`turnIndex` for `submit` is the last question on screen (`turns.length - 1`); for `retry` it is the question being retried, which is also the last one on screen while the next is held back.

**"Try again" after 5c** calls `submitInterviewAnswer` again with the same text and index. The saved answer matches, so only the question is requested. **"Try again" after failed scoring**, and the feedback button on the live page, call `endInterviewEarly`.

All input is checked at run time: id with `isValidSessionId`, else `NOT_FOUND`; text must be a string, blank gives `EMPTY_ANSWER`; `turnIndex` must be an integer from 0 to 999, else `MOVED_ON` (it becomes part of a field path).

### Texts: `lib/interview/messages.ts`
Pure, no server imports, so both groups and the tests use the same functions. All texts are those of the proposal.

```ts
feedbackButtonLabel(n: number): string            // 1
answersSaved(n?: number): string                  // "Your 1 answer is saved." / "Your 4 answers are saved." / "Your answers are saved."
questionLimit(): string                           // 5a
questionBudget(n: number, resetsAt: Date): string // 5b
questionFailed(): string                          // 5c
scoringFailed(n?: number): string                 // 6a
scoringFailedAfterFree(n: number): string         // 4c
scoringLimit(n: number): string                   // 4d
scoringBudget(n: number, resetsAt: Date): string  // 6b
retryLimit(): string                              // 5d
retryBudget(resetsAt: Date): string               // 5d
MESSAGES: { scoringInProgress /*7b*/, movedOn /*8a*/, alreadyFinished /*8b*/, answerBlocked /*8c*/,
  notFound, answersAppeared /*3b*/, closeFailed /*3b*/, closed /*3a*/, confirmFinish /*2a*/, confirmClose /*3*/,
  preparing /*2b*/, notCounted /*9d*/, leaveTitle, leaveBody /*11a*/, noAnswers, alreadyFinishedClose, retryFailed, sendFailed }
```
The month is formatted in UTC. Texts that the proposal does not have (**new**, neutral):
- `noAnswers`: "This interview has no saved answers yet."
- `alreadyFinishedClose`: "This interview is already finished. You can open it in the Report tab."
- `retryFailed`: "We couldn't check this attempt just now. Your earlier answer and feedback are kept. Please try again in a few minutes."
- `sendFailed`, when the request itself fails in the browser: "We couldn't reach the server. Your text is still in the box. Please send it again." Sending again is safe (8). For a failed finish or close request use `scoringFailed()` and `closeFailed`.

An exception's own message is never returned from these five actions: log it with `logError` and map it to one of the codes above. "Unauthorized", "Enter an answer first" and "Time is up" keep today's text.

## Contracts: store (`lib/interview/store.ts`)
`Session` = `InterviewSessionDoc & { _id: ObjectId }`. Every filter has `_id`, `userId` and `status: "in_progress"`, written `...own` below.

```ts
const unanswered = { $not: /\S/ };  // missing, null, empty or blank
const noLiveClaim = (now: Date) => ({ $or: [
  { "scoringClaim.startedAt": { $exists: false } },
  { "scoringClaim.startedAt": { $lte: new Date(now.getTime() - SCORING_LEASE_MS) } },
]});
export function hasLiveClaim(doc: Pick<InterviewSessionDoc, "scoringClaim">, now?: Date): boolean;
```

| Function | Extra filter | Update | Returns |
|---|---|---|---|
| `saveAnswer({userId, sessionId, turnIndex: i, answer})` | `turns: {$size: i+1}`, `turns.i.answer: unanswered`, `noLiveClaim` | `$set` the answer and `updatedAt`; `$unset scoringClaim` | document after, or null |
| `appendNextQuestion({userId, sessionId, turnIndex: i, question, level?, practice?})` | `turns: {$size: i+1}`, `turns.i.answer: /\S/` | `$set` `turns.<i+1>` = `{question, level?}`, `updatedAt`, and for practice `turns.i.feedback`, `turns.i.attempts: 1`, `turns.i.bestScore` (only with feedback) | boolean |
| `saveRetry({userId, sessionId, turnIndex: i, previousAttempts, feedback, best?: {score, answer}})` | `turns: {$size: i+2}`, `turns.i.answer: /\S/`, `turns.<i+1>.answer: unanswered`, `turns.i.attempts` = `previousAttempts` or `{$exists: false}`, `noLiveClaim` | `$set` feedback, `attempts: (previousAttempts ?? 1) + 1`, and with `best` the best score and answer | boolean |
| `claimScoring({userId, sessionId, token, now})` | `turns: {$elemMatch: {answer: /\S/}}`, `noLiveClaim` | `$set scoringClaim: {token, startedAt: now}`; `$inc scoringAttempts: 1` | document after, or null |
| `releaseScoring({userId, sessionId, token, refund})` | `scoringClaim.token: token` | `$unset scoringClaim`; with `refund` also `$inc scoringAttempts: -1` | void; logs, never throws |
| `storeReport({userId, sessionId, token, feedback, completedAt, excluded})` | `scoringClaim.token: token` | `$set` status, feedback, `updatedAt`, `completedAt`, and `excludedFromVerdict: true` when excluded; `$unset scoringClaim` | boolean, true for the winner |
| `closeWithoutAnswers({userId, sessionId})` | `turns: {$not: {$elemMatch: {answer: /\S/}}}` | as `completeInterviewWithoutFeedback` today | boolean |

- `appendNextQuestion` must use `$set` on the next index, which appends when the index equals the array length. `$push` on `turns` together with `$set` on `turns.i.*` is rejected by MongoDB as a conflict.
- `saveAnswer` clears an expired claim, so a very late scorer cannot store a report that lacks the new answer.
- These replace `answerLastTurn`, `appendQuestion`, `recordTurnFeedback`, `setTurnBest`, `completeInterviewSession` and `completeInterviewWithoutFeedback`, which have no other callers. Remove them.
- `createInterviewSession` writes `schemaVersion: SESSION_SCHEMA_VERSION`. The start route needs no change.

## Contracts: AI
```ts
// lib/ai/budget.ts - isProviderOverCap and enforceAiBudget keep their behaviour
export type ConfirmedProviders =
  | { ok: true; providers: AiProvider[] }                       // order: gemini, groq
  | { ok: false; reason: "over-cap" | "unreadable" | "none" };
/** Providers with a key whose cap and spend were both read and are under the cap. Never throws. */
export async function getConfirmedProviders(feature: AiFeature, now?: Date): Promise<ConfirmedProviders>;
```
Any confirmed provider gives `ok`. Otherwise `unreadable` if one could not be read, else `over-cap`, or `none` without keys. A failed read of the admin caps counts as unreadable here: split the throwing read out of `readOverrides`, which keeps its fallback for other callers. A cached value within its 60 s is fine. A spend that is not a finite number is unreadable.

```ts
// lib/interview/generator.ts
export interface InterviewReport { summary: string; strengths: string[]; improvements: string[]; score: number; answerScores?: unknown }
/** One attempt over the given providers. Never throws. */
export async function generateFinalReport(
  input: InterviewSessionInput, options: { providers: readonly AiProvider[]; deadlineAt: number }
): Promise<{ ok: true; report: InterviewReport } | { ok: false; requestSent: boolean }>;

generateInterviewTurn(input, isFinal, options?: { deadlineAt?: number })
generateAnswerFeedback(question, answer, round?, options?: { deadlineAt?: number })
```
- **Same prompts** as today with `isFinal = true`.
- **Order:** each provider in turn while time is left. A failure, an empty reply or an unusable report moves on to the next one.
- **Usable report:** a JSON object (code fences removed) with `type: "feedback"`, a `summary` string that is not blank, and a `score` that is a number or numeric string, finite, 1 to 10. Null, booleans and blanks are refused; nothing is clamped, rounded or defaulted. `strengths` and `improvements` keep only non-blank strings.
- **Deadline:** an `AbortController` with a timer covers the request and reading the body; always clear the timer. Pass the signal to `fetch` and to the Groq client. For the final report also pass `maxRetries: 0`, because the client retries twice by default.
- **`requestSent`** becomes true directly before the first request leaves.
- Split "send the request and record the cost" from the existing budget check, so both paths share it and the final path relies on `getConfirmedProviders` alone.
- Without `options`, `generateInterviewTurn` and `generateAnswerFeedback` behave exactly as now (daily practice, interview start). `submit` and `retry` pass `deadlineAt: Date.now() + AI_DEADLINE_MS`, so a slow question ends in 5c and not in a cut-off request.

## Contract: finishing (`lib/interview/finish.ts`, server only)
```ts
export type FinishOutcome =
  | { kind: "report"; session: Session & { feedback: InterviewFeedback } }
  | { kind: "closed" }
  | { kind: "failed"; failure: InterviewFailure };   // stage "scoring"
export async function finishInterview(userId: string, sessionId: string, via: "live" | "report-tab"): Promise<FinishOutcome>;
```
1. Read the session. None: `NOT_FOUND`. Completed: return the stored report, or `closed`. No AI call.
2. No answers: from the Report tab `NO_ANSWERS`. From the live page `closeWithoutAnswers`; if that is refused, start again at 1. If it throws, `CLOSE_FAILED`.
3. Live claim: `SCORING_IN_PROGRESS`.
4. `getConfirmedProviders("interview")`. `over-cap`: `AI_BUDGET_REACHED` (6b). Otherwise not ok: `SCORING_FAILED` (6a). Nothing was written, so no attempt is used.
5. `claimScoring` with `crypto.randomUUID()`. Null: start again at 1, at most two passes, then `SCORING_IN_PROGRESS`. **From here only the returned document is used**, so the report covers every answer saved when scoring starts.
6. If `scoringAttempts > FREE_SCORING_ATTEMPTS`: `enforceAiUse(userId, "interview")`. If it throws, release with refund and return 4d, 6b or 6a. Deciding after the claim keeps the count exact with two tabs.
7. `generateFinalReport` with the answered turns, the session's own settings and `deadlineAt = claim time + AI_DEADLINE_MS`.
8. Not ok: release, with refund only when `requestSent` is false. Return 4c when a request was sent and `scoringAttempts >= 3`, else 6a.
9. `storeReport`, with `excluded = via === "report-tab" && session.schemaVersion === undefined`. If refused, read again: a completed session is returned as the report, anything else is 6a.
10. Winner only: `persistAnswerScores`, then `appendFeedbackToCvTopics`. Both move here from `app/interview-actions.ts` and still never throw.

Any other exception after step 5 releases the claim without refund and gives 6a.

- **Settings:** use `normalizeSessionSettings(session)` whatever `roundsPractice` says, so practice stays practice and the round's own rubric is used. For sessions without settings the prompt is the same as today.
- **Admins** are exempt inside `enforceAiUse`, so their later tries are not counted. The monthly cap applies to them like to everyone.
- **A crash between 9 and 10** loses that interview's per-question scores and CV topic feedback; the report itself is safe. This is as today and accepted: repeating the work would mean storing the raw scores on the session. Both writes are already safe to repeat.
- **A crash during scoring** leaves the claim, which expires after 2 minutes. The attempt stays used (4b).

## Answer flow (`submitInterviewAnswer`)
1. Sign-in, input checks, then `saveAnswer`. Without `turnIndex`, read the session first and use its last question.
2. If refused, read again, with `same` = the stored answer of question `i` equals the trimmed text. First match wins:

| State | Result |
|---|---|
| Not found | `NOT_FOUND` |
| Completed, `same`, report stored | `done: true` with the stored report |
| Completed | `ALREADY_FINISHED` |
| `same`, a next question exists | That stored question, with the stored practice feedback and levels |
| `same`, live claim | `SCORING_IN_PROGRESS`, `answerSaved` |
| `same` | Continue at 3 |
| Live claim | `ANSWER_BLOCKED_BY_SCORING` |
| Anything else | `MOVED_ON` |

3. Time up or `maxTurns` reached: `finishInterview(..., "live")`; failures also carry `answerSaved: true`. No daily limit check here.
4. Otherwise `enforceAiUse`, the next question, `appendNextQuestion`. A limit gives 5a, the cap 5b, anything else 5c, all with `stage: "question"`, `answerSaved` and `answeredCount`.
5. If `appendNextQuestion` is refused, read again: finished gives `done: true` with the stored report, an existing next question is returned, otherwise 5c. Two submits can therefore cost two AI calls but give one question.

A reply of type `feedback` when a question was asked for is now 5c. It no longer ends the interview, because every ending goes through `finishInterview`. An answer sent just after time is up is still accepted, as today, and is included (7d).

**Retry** keeps its checks and order. Unfinished and "no live claim" are checked before the AI call and again in `saveRetry`. A refused save gives `ALREADY_FINISHED`, `ANSWER_BLOCKED_BY_SCORING` or `MOVED_ON`; limits use `stage: "retry"`.

**`closePastInterview`:** `closeWithoutAnswers`. If refused, read again: none `NOT_FOUND`; completed without a report is success; completed with one `ALREADY_FINISHED` (`alreadyFinishedClose`); otherwise `ANSWERS_APPEARED`. If it throws, `CLOSE_FAILED`.

## Who counts what (criterion 9)
```ts
// lib/interview/jobReadyVerdict.ts
export function countsTowardVerdict(s: { mode?: "practice" | "real"; excludedFromVerdict?: boolean }): boolean;
```
`excludedFromVerdict` is copied, only when true, through `CompletedSessionScore`, `ProgressSessionInput` and `TrendPoint`.

| Must skip | Where |
|---|---|
| Verdict and graph (Progress tab, home card, home widget) and the Share button | `computeJobReadyVerdict` filter |
| Report card verdict, scores and interview count | `buildSnapshot` filter |
| Report card question count and skills | `REAL_ONLY` in `answerScoreStore.ts` adds `excludedFromVerdict: { $ne: true }`; `saveAnswerScores` gets a fifth argument `options?: { excludedFromVerdict?: boolean }`, passed only when excluded |

| Must not skip | Why |
|---|---|
| Report, report link, list row, export | It is a normal report |
| Score trend, topic scores, revision tips | Included, like practice |
| Home widget numbers (`buildHomeSummary`) and the readiness topics (`getReadinessSummary`) | They include practice today; only the verdict on those cards skips it |
| Learning plan, its count and staleness; CV topic feedback | Included (9c) |
| Admin growth funnel, latest role for daily practice | Not about the verdict |

`toInterview` in `lib/export/data.ts` passes `excludedFromVerdict` on, only when true, for the note on the printable report.

## Flag
`interview.finishRecovery: process.env.NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY !== "false"`, with `FLAG_META` label "Finish interrupted interviews" and `needs: ["interview.enabled"]`. The admin page lists it automatically. The page reads it from `useFeatureFlags()`, which the root layout fills from the database; a missing value reads as off.

**The two Report tab actions do not check the flag.** F2 limits it to the buttons, a change applies on the next page load, and an open page should not get an error that has no agreed text. The actions touch only the user's own interview and do nothing "End interview" cannot do.

## UI (group B)
| File | Content |
|---|---|
| `PastInterviews.tsx` | The list, its rows, row confirmation, row message, the two new actions. Props: `sessions`, `openSessionId: string \| null`, `recoveryOn`, `roundsOn`, `error`, `onOpen(id)`, `onDetail(detail)`, `onRefresh(): Promise<void>` |
| `InlineConfirm.tsx` | The shared strip. Props: `title`, `description?`, `confirmLabel`, `busy?`, `onConfirm`, `onCancel` |
| `MessageSlot.tsx` | The always-mounted status element with its buttons |
| `liveNotice.ts` | Pure: `liveNoticeFor(failure, { questionOpen, timeUp })` returns `{ message, form: "open" \| "no-submit" \| "hidden", actions: ("retry-question" \| "feedback" \| "retry-scoring" \| "open-report" \| "setup")[] }` |
| `LeaveGuard.tsx` | `active`, `fallbackFocusRef`: link capture, `beforeunload`, dialog |
| `app/components/leaveGuard.ts` | `registerLeaveGuard(ask: () => Promise<boolean>): () => void` and `confirmLeave(): Promise<boolean>`, which is true when nothing is registered |

`liveNoticeFor`, with "block" = `form: "hidden"`:

| Code | Stage | Form | Actions |
|---|---|---|---|
| `AI_LIMIT_REACHED` | question | block | feedback |
| `AI_BUDGET_REACHED` | question | block | setup |
| `QUESTION_FAILED` | question | block | retry-question, feedback |
| `MOVED_ON`, `ANSWER_BLOCKED_BY_SCORING`, `EMPTY_ANSWER`, any `retry` | - | open | - |
| `ALREADY_FINISHED` | - | no-submit | open-report, setup |
| `SCORING_IN_PROGRESS` | scoring | block | retry-scoring |
| `SCORING_FAILED` | scoring | open if `questionOpen` and not `timeUp`, else block | retry-scoring; plus setup when block |
| `AI_LIMIT_REACHED`, `AI_BUDGET_REACHED` | scoring | same | none; setup when block |
| Others | - | open | - |

- **Detail view:** remove `"detail"` from `Phase`. A loaded `detail` covers the Report tab whatever the phase, and "Back" only clears it. A finished interview clears it.
- **Time up while sending:** keep a "finish when idle" ref. The timer sets it if a request is running; when that ends without `done`, call `handleEnd(true)`.
- **Time left on a row:** `createdAt + durationMinutes`, checked on click.
- **Sign out:** `handleLogout` in `Navigation.tsx` starts with `if (!(await confirmLeave())) return;`. A click listener cannot do this alone, because the profile card closes while the dialog is open.
- **Links:** one capture listener on `document` calls `preventDefault` and `stopPropagation`, then "Leave" uses `router.push(href)`.
- `ConfirmDialog` gets `cancelLabel?: string`, default "Cancel".

## Deviations made while building group A
- **New code `ANSWER_NOT_SAVED`** (text `sendFailed`, no `stage`): no listed code fits a technical failure before the answer is stored. `liveNoticeFor` treats it as "Others": form open, text kept, no actions.
- **A refused answer whose question is open again when read** returns `ANSWER_BLOCKED_BY_SCORING`, not `MOVED_ON`: a scoring that ended in between is the only cause.
- **Final scoring always sends the session's own `difficulty`**, as "End interview" did. The last answer of an adaptive interview used the current level before.

## Deviations made while building group B
- **Two more files**, so that `MockInterviewApp.tsx` gets shorter: `InterviewReport.tsx` (feedback view, detail view, 9d note) and `LiveSlot.tsx` (the live message with its buttons and the feedback confirmation).
- **`PastInterviews` has one more prop, `visible`:** it stays mounted while a report covers the list, so a running request is not forgotten.
- **`liveNoticeFor`:** `CLOSE_FAILED` is treated like `SCORING_FAILED`, because its text says "try again". `SCORING_IN_PROGRESS` and "Others" also offer "Back to setup" once no answer can be added (6e).
- **Time up during a request that already was a finishing attempt:** the page does not start a second one by itself, which would use another attempt. "Try again" is shown.
- **After `ALREADY_FINISHED`** the interview counts as finished: no leave question, no automatic end, no "End interview", and the typed text stays.
- **A practice retry without usable feedback** keeps the text in the box like a refused one, because the attempt was not stored.

## Adding "Continue" later
The row already has the first button slot. A later action returns the saved turns, start time and settings of an unfinished interview whose time is not up. If the last question is answered, it uses the same "ask the next question" step as `submit`, so keep that step as its own function in `app/interview-actions.ts`. Question index, claim and conditional writes already make two tabs safe. Nothing here changes `createdAt`, or `turns` of an unfinished interview, on its own.

## Impacted Files
| File | Change | Group |
| ---- | ------ | ----- |
| `types/interview.ts`, `lib/interview/finishConfig.ts`, `messages.ts`, `finish.ts` | add | A |
| `lib/interview/store.ts`, `generator.ts`, `answerScoreStore.ts`, `sessionView.ts`, `progress.ts`, `jobReadyVerdict.ts` | modify | A |
| `lib/ai/budget.ts`, `lib/reportCard/snapshot.ts`, `lib/export/data.ts` | modify | A |
| `lib/featureFlags.ts`, `lib/admin/flagMeta.ts` | modify | A |
| `app/interview-actions.ts` | modify | A |
| `app/mock-interview/layout.tsx` and `__tests__/layout.test.tsx` | modify: `maxDuration` | A |
| `FEATURE_FLAGS.md`, `MOCK_INTERVIEW_SETUP.md` | modify | A |
| `lib/interview/__testutils__/fakeSessions.ts` | add | A |
| Tests in `lib/**/__tests__`, `app/__tests__`, `app/api/interview/__tests__` | add, modify | A |
| `app/mock-interview/PastInterviews.tsx`, `InlineConfirm.tsx`, `MessageSlot.tsx`, `liveNotice.ts`, `LeaveGuard.tsx`, `LiveSlot.tsx`, `InterviewReport.tsx`, `app/components/leaveGuard.ts` | add | B |
| `app/mock-interview/MockInterviewApp.tsx`, `AnswerFeedbackPanel.tsx` | modify | B |
| `app/components/Navigation.tsx`, `app/admin/components/ConfirmDialog.tsx`, `app/reports/interview/[id]/page.tsx` | modify | B |
| Tests in `app/mock-interview/__tests__` (except layout), `app/components/__tests__`, `app/admin/__tests__`, `app/reports/__tests__` | add, modify | B |

Checked, no change: `app/api/interview/start/route.ts`, `lib/dailyPractice/scorer.ts`, `lib/aiLimits/*`, `lib/ai/spend.ts`, `lib/jobReady/*`, `lib/analytics/funnel.ts`, `lib/interview/homeSummary.ts`, `lib/featureFlagOverrides.ts`, `lib/db/indexes.ts`, `backend/`.

## Commands
`npm ci`, `npm run dev`, `npx tsc --noEmit`, `npm test -- <files>`, `npm run build` (CLAUDE.md). No linter. Checked on the base commit: `tsc` is clean, and the 42 existing suites for interviews, the interview page and Navigation pass (338 tests). The full suite and the build were not run for this design.

## Risks
- **Pages opened before the release** keep working only if the deployment keeps its action ids. Next derives them from a build key that its build cache holds for up to 14 days; a new key makes any open page's next action fail until reload, as with every deployment. Saved answers are then reachable through criterion 1.
- **During the rollout** an older server version may still handle some requests. It does not know the claim or the question index, so 7 and 8 hold fully only once it is gone. An interview started on it has no marker.
- **Rollback** needs no data change, but the earlier version ignores `excludedFromVerdict`, so excluded interviews would count while it runs.
- **60 seconds** now also bounds the other actions on this page, such as the learning plan. The value may be shorter or longer than the platform default; check one learning plan run after release.
- **A stopped request** may still be billed by the provider without being recorded, because the cost is known only from a reply. This already applies to failed requests.
- **MongoDB behaviour** that a fake collection cannot prove (`$set` on the next index, `$not` with a pattern, simultaneous claims) is covered by the check against a real database in test.md.
