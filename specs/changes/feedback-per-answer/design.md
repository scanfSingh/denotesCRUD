# Design: feedback-per-answer

Layout, classes, states and focus are in `ux.md`; texts and criteria (numbers in brackets) are in `proposal.md`.

## Approach
Everything needed is already stored or known. The server adds each stored score to its answer in **one function**, `withAnswerScores`, used by every way a report reaches its owner. Every finish path also returns the report's `detail`, the shape a past interview already uses, so the just-finished and past reports render the same data with one `Transcript` component. The minimum is copied onto each new session and applied once, when the interview is finished, through the existing `excludedFromVerdict`; the verdict, graph and report card already honour it.

**Rejected:** *copying the scores onto the session* (a second copy, and older interviews would need a migration); *returning the scores from memory after finishing* (a failed save would show scores that are gone later, 1a); *working out the exclusion whenever the verdict is read* (every reader would need the answers, and results could change, 3d); *`Transcript` on the print page* (it has its own white markup, so it shares only the rule, `answerResult`).

## Data model
No migration, index, flag or environment variable. One optional field:
```ts
// lib/interview/store.ts, InterviewSessionDoc
/** Answers needed to count towards Job ready, fixed at the start. Missing = started before the rule. */
minAnswersForVerdict?: number;
```
`createInterviewSession` always writes it, also for practice and whatever the flags (3d), from the one constant `MIN_ANSWERS_FOR_VERDICT = 5` in `lib/interview/jobReadyVerdict.ts`. It is not an input of the function.

## Contracts: scores (part 1)
```ts
// types/interview.ts
export interface ReportTurn { question: string; answer?: string; bestScore?: number; score?: number; tip?: string }
/** Missing = scores are switched off: show nothing about them. */
export type AnswerScoresState = "ready" | "unavailable";

// lib/interview/reportScores.ts (new, server only)
export function matchScores(turns: ReportTurn[], rows: InterviewAnswerScoreDoc[]): ReportTurn[];
/** Reads the flag and the rows. Never throws, never writes, no AI. */
export function withAnswerScores(userId: string, sessionId: string, turns: ReportTurn[]):
  Promise<{ turns: ReportTurn[]; scores?: AnswerScoresState }>;

// lib/interview/answerResult.ts (new, pure, client-safe)
export interface AnswerResult { line?: { kind: "score" | "best" | "missing"; text: string }; tip?: string }
export function answerResult(turn: ReportTurn, scores: AnswerScoresState | undefined, showBest: boolean): AnswerResult;

// lib/interview/sessionView.ts, InterviewDetailView
turns: ReportTurn[]; scores?: AnswerScoresState;
// app/interview-actions.ts: replaces the duplicated interface
export type InterviewDetail = InterviewDetailView;
// InterviewStepResult (done: true) and EndInterviewResult (with feedback) add
detail?: InterviewDetail;   // always sent by this version; optional because an older server omits it
```
**Matching (1c).** Count only turns whose answer is not blank, from 0. Turn number k gets a row only if `turnIndex === k` and the stored `question` and `answer` are strictly equal to the turn's. The score must be a finite number from 1 to 10. Otherwise the turn gets neither score nor tip; there is no search by text and no guess. If there are duplicate rows, the first match wins.

**`withAnswerScores`:** flag `interview.progressTracking` from `resolvedFlags()` (`lib/export/enabled.ts`). Off: the turns unchanged, no `scores`, no read. On: `getAnswerScoresForSession(userId, sessionId)` (filters by user, 1i), then `scores: "ready"`. An error is logged with ids only and gives `scores: "unavailable"` with unchanged turns (1e). The report itself is already read or stored by then, so it is never affected.

**`answerResult`,** first match wins; a tip shows only with `scores === "ready"` and a non-blank answer:
1. Blank answer: no line (1d).
2. `showBest` and a number in `bestScore`: "Best: 7 / 10" (1f), also when scores are off or unavailable.
3. `scores` is not "ready": no line.
4. With a score "Score: 7/10", without one "Not scored".

`showBest` is `roundsOn && detail.mode === "practice"`, and false on the print page.

**Where rows are read:** a private `reportDetail(session)` in `interview-actions.ts` (`toInterviewDetail` + `withAnswerScores`) serves `doneStep` (now async: last answer, time up on the server, a resend after the finish), `endInterviewEarly` ("End interview", time up on the page), `finishPastInterview` and `getMyInterviewDetail`. The print page calls `withAnswerScores` itself, not in `load`, which also runs for the title.

A continued interview finishes through the same actions. `finishInterview` awaits the score save before it returns, so the finishing request reads its own scores. No path adds an AI call. `toSavedTurns` and the replies of an open interview do not change.

**Page.** `Transcript({ turns, scores, showBest })` in `app/mock-interview/Transcript.tsx` renders the unavailable message and the list; the headings stay with the callers. `InterviewDetailView` always shows it. `FeedbackView` gets `detail?` and `roundsOn`, and shows it after `children` only when `detail?.scores` is set, so with the flag off or an older server it looks as today.

## Contracts: role (part 2)
```ts
// lib/interview/setupPrefill.ts
export const ROLE_REQUIRED = "ROLE_REQUIRED";
/** The user gave this role: not blank and not the earlier default, "Software Engineer". */
export function isGivenRole(session: { role: string }): boolean;
// app/interview-actions.ts, InterviewSummary
/** The role may be suggested for the next interview. */
roleGiven: boolean;
```
**Order in `POST /api/interview/start`:** 401 signed out; 404/503 feature gate; 503 not configured; **400 `{ error: MESSAGES.roleRequired, code: "ROLE_REQUIRED" }`**; then CV size, reading and saving the CV, daily limit and budget, AI, create. The role is `typeof value === "string" ? value.trim() : ""`; the trimmed text is used and stored (2e).

**Page:**
- `handleStart` clears old errors, checks CV and role together, focuses the first field with a problem, and sends `role.trim()`. A reply with code `ROLE_REQUIRED` sets the role error instead of the start error (2d).
- Suggestion: once per page load, when the first list has arrived (`receivedAt > 0`). It takes the first row with `roleGiven`; rows are newest first. A ref, set by typing and by a role in the link, blocks it. Later refreshes of the list never suggest (2g).
- The browser gets only the boolean, because the page already has every role.

Part 3 extends `isGivenRole` with the optional `minAnswersForVerdict`: with it, "Software Engineer" is a role the user gave (2h). Until then it is always skipped.

## Contracts: minimum (part 3)
```ts
// lib/interview/sessionView.ts
export interface AnswerShortfall { answered: number; needed: number }
/** Real interview, stored minimum, fewer non-blank answers than that; else null. */
export function answerShortfall(s: Pick<InterviewSessionDoc, "mode" | "turns" | "minAnswersForVerdict">): AnswerShortfall | null;
// InterviewDetailView and the result of loadInterview (lib/export/data.ts)
/** Only on an interview stored as excluded. */
tooFewAnswers?: AnswerShortfall;
// lib/interview/messages.ts
export function minAnswersRule(min: number): string;            // 3g, and the public answer in 4c
export function verdictNote(r: { excludedFromVerdict?: true; tooFewAnswers?: AnswerShortfall }, verdictOn: boolean): string | null;
```
**At finish** (`scoreClaimed`): `excluded = recovery rule || answerShortfall(session) !== null`, from the claimed document, so it covers exactly the scored answers. The same value goes to `storeReport` and to the score rows. The stored mode counts, not the rounds flag, so a short practice interview gets neither the marker nor the note.

**In the report:** the server sends `tooFewAnswers` (N and the stored minimum) only when `excludedFromVerdict` is stored. The rest of the session document stays on the server.

**`verdictNote`:** with `tooFewAnswers`, the 3j text, or null when the verdict is off (**not** the recovery note). Otherwise with `excludedFromVerdict`, `MESSAGES.notCounted` as today. Otherwise null.

**Both causes** cannot meet: the recovery rule needs a session without `schemaVersion`, and every session with a minimum has one. If they ever did, `verdictNote` gives the 3j note, and never two.

`verdictOn` is `progressTracking && jobReadyVerdict`: on the page from the flags it has, on the print page from `flags`. The setup line uses the same value and `roundsOn && mode === "practice"`. `buildVerdictAriaLabel` reuses `formatVerdictSummary` for "insufficient"; with none it starts "No interviews that count yet." (3f).

## Impacted Files
"role" = the start helper types or sends a role; no assertion is removed. `test.md` says what the tests check.

| File | Change | Part |
|---|---|---|
| `lib/interview/reportScores.ts`, `lib/interview/answerResult.ts`, `app/mock-interview/Transcript.tsx` | add | 1 |
| `lib/interview/sessionView.ts`, `app/mock-interview/InterviewReport.tsx`, `app/reports/interview/[id]/page.tsx` | modify | 1, 3 |
| `lib/interview/messages.ts`, `app/interview-actions.ts`, `app/mock-interview/MockInterviewApp.tsx` | modify | 1, 2, 3 |
| `types/interview.ts` (1), `app/api/interview/start/route.ts` (2) | modify | |
| `lib/interview/setupPrefill.ts` | modify | 2, 3 |
| `lib/interview/rounds.ts` (3l) and its test, `lib/interview/jobReadyVerdict.ts`, `store.ts`, `finish.ts`, `lib/export/data.ts`, `app/u/[slug]/ReportCardView.tsx` | modify | 3 |
| `app/components/home/guestFeatures.ts`, `app/components/mockInterview/landingContent.ts` | modify: wording | 1, 3 |
| `MOCK_INTERVIEW_SETUP.md` (1, 2, 3), `FEATURE_FLAGS.md` (1, 3) | modify | |
| `lib/interview/__tests__/reportScores.test.ts`, `answerResult.test.ts`, `app/__tests__/interview-actions.scores.test.ts`, `app/mock-interview/__tests__/Transcript.test.tsx`, `page.scores.test.tsx` | add | 1 |
| `app/__tests__/interview-actions.test.ts` (also 2), `interview-actions.finish`, `.continue`, `.cv`, `.limit`, `.practice` and `interview-limits.actions` (`.test.ts`) | modify where a report is returned: the mock gets `getAnswerScoresForSession`; exact replies also expect `detail` | 1 |
| `app/api/interview/__tests__/start-role.test.ts`, `app/mock-interview/__tests__/page.role.test.tsx` | add | 2 (`page.role` also 3) |
| `app/api/interview/__tests__/`: `start-analytics`, `start-cv`, `start-failure`, `start-limit`, `start.rounds`; `app/__tests__/ai-deadline-callers` (`.test.ts`) | modify: role; `start-cv` expects the sent role, not the default | 2 |
| `app/mock-interview/__tests__/`: `page`, `page.answer-limit`, `page.continue`, `page.cvsource`, `page.download`, `page.learningplan`, `page.practice`, `page.recovery`, `page.video` (`.test.tsx`) | modify: role | 2 |
| `lib/interview/__tests__/`: `finish`, `store.finish`, `sessionView`, `messages`, `jobReadyVerdict`; `lib/export/__tests__/data` (`.test.ts`); `app/components/__tests__/JobReadyVerdict.test.tsx`, `app/u/[slug]/__tests__/page.test.tsx` | modify | 3 |
| `app/mock-interview/__tests__/page.minimum.test.tsx` (add), `app/components/home/__tests__/GuestHome.threshold.test.tsx` (the module mock gets the new constant) | add, modify | 3 |
| `app/reports/__tests__/pages.test.tsx` (mock `answerScoreStore`: the fake database has no `sort`), `app/components/home/__tests__/guestFeatures.test.ts`, `app/components/__tests__/MockInterviewLanding.test.tsx` | modify | 1, 3 |
| `app/mock-interview/__tests__/PastInterviews.test.tsx` (`roleGiven` in the typed row; 2 only), `lib/interview/__tests__/setupPrefill.test.ts` | modify | 2, 3 |

**Checked, no change:** the Java backend reads only `role` of `interviewSessions` (daily practice), and no action is added, so `roadmap.md` stays; `lib/export/markdown.ts` and `allData.ts` pick their fields; `lib/reportCard/*`, `progress.ts` and `answerScoreStore.ts` already honour the marker; `lib/dailyPractice`, `generator.ts`; `start-gate`, `page.start-failure`, `page.deeplink` and `page.progress` tests.

**Commands** are those in CLAUDE.md. Not run for this design.

## Rollout and rollback
- **Pages loaded before the release** ignore `detail`, `scores` and `roleGiven`. They send their default role, which is accepted, and show the older note for a short interview. Such an interview gets a stored minimum, so that default role can be suggested afterwards.
- **New page, older server:** no `detail` or `roleGiven`, so no transcript after finishing and no suggestion.
- **Older server finishes a new interview:** a short one is stored without the marker and counts. It stays that way and shows no note, because the note needs the stored marker.
- **Rollback:** the older version ignores the new field and honours stored markers, with its older note. Nothing to undo.

## Risks
- **Scores arrive after the report is stored.** A second tab that opens the report in between may show "Not scored" once.
- **Two sources for the scores flag, as today:** saving uses the environment default, display uses the admin setting. If the environment turns it off and the admin page turns it on, answers read "Not scored". The defaults agree.
- **Interviews finished by much older versions** may have stored text that differs from the session. They then say "Not scored", never a wrong score.
- **`INTERVIEW_MAX_TURNS` below 5** would make it impossible for an interview to count; MOCK_INTERVIEW_SETUP.md gets a note. Its "Optional tuning" example shows 6, the code default is 40.
