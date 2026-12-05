# Design: interview-rounds-practice-mode

## Approach
Add three session-level settings (`round`, `mode`, `adaptive`) plus per-turn practice data. `lib/interview/rounds.ts` (new, pure) owns the round enum, labels/descriptions, per-round prompt fragments (question style and scoring rubric) and the adaptive-level function. The generator builds its system prompt from the round (`buildSystemPrompt(round, mode, adaptive)`), and in practice mode extends the JSON contract of the non-final response so ONE call returns the feedback for the just-answered question and the next question:
`{"type":"question","question":"...","feedback":{"score":1-10,"right":[..],"missing":[..],"strong":[..]}}`.
A retry uses a new `generateAnswerFeedback` path (same provider/fallback code, small dedicated prompt, response `{"type":"feedback-only","feedback":{...}}`), still behind `enforceAiUse`. Parsing is tolerant: malformed or missing feedback yields `feedback: null` and the question is still returned (the existing "treat raw text as question" fallback is kept). When the feedback is null the UI shows "Feedback unavailable for this answer".

Adaptive level is computed server-side from the last answer's score (`nextLevel(current, score)`: >=8 harder, <=5 easier, else same, clamped easy/medium/hard); the level used for the next question is passed to the prompt and recorded on that turn (`level`). The UI chip shows "Level: <current> -> next one harder/easier/same" from the same function. On a retry, the level is not changed (retry does not move the ladder) and the retry score only updates `bestScore`.

Adaptive in real mode: when adaptive is on in real mode, the same single call also returns a hidden integer `lastScore` (1-10) for the answer just given (no feedback text is requested or shown). The server uses it with the same `nextLevel` function and records the level on the appended turn. The hidden score is never returned to the client, is not stored as an answer score and does not feed the verdict (which still uses the final evaluation). The real-mode UI shows no per-answer score or level chip. When adaptive is off, the prompt carries no adaptive note and no score is requested. Missing/malformed `lastScore` keeps the level unchanged.

Flow decision (cost, in practice mode): the combined call happens on submit, so the next question is already generated and stored (appended) when feedback is shown; "Next question" just reveals it client-side. "Retry this question" re-opens the same question with the answer box and calls the feedback-only action. Because the next question was generated from the first attempt's score, a much better retry does not regenerate it; accepted trade-off to keep one call per answer (documented in MOCK_INTERVIEW_SETUP.md).

Readiness exclusion: sessions get `mode`. `CompletedSessionScore` and `TrendPoint` gain `mode` ("practice"|"real", default "real" on read). `computeJobReadyVerdict` and `buildSnapshot` filter out `mode === "practice"` (defence in depth, so every caller - Progress tab, home card, widget, report card - is safe even though they pass `view.trend`). `aggregateProgress` keeps practice points in `trend` (labelled, so the Progress chart/history can show them) but verdict/report-card inputs drop them. Report-card `questionsCount` and `skillTopics` use only real-mode answers (`interviewAnswerScores` gets a `mode` field, default "real" on read; queries treat missing as real). Decision on topic stats: practice answer scores DO feed per-topic stats, weak-topic suggestions, revision tips and the learning plan (they are the best learning signal), but NOT the verdict, report card skills or question count. In practice sessions, the persisted per-answer score is the turn's `bestScore` when present (else the final call's score); topic labels still come from the final call.

Session summary/detail return `round`, `mode` and (detail) per-turn `bestScore`; the UI shows e.g. "Technical · Practice" labels. Old docs: all reads go through `normalizeSessionSettings(doc)` defaulting to technical/real/adaptive false.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/interview/rounds.ts | create | `InterviewRound`, `InterviewMode` types, `ROUNDS` metadata (label, description, style, rubric), `parseRound`, `parseMode`, `nextLevel`, `levelTrend`, `normalizeSessionSettings`. |
| lib/interview/generator.ts | modify | Build system prompt from round/mode/adaptive; extend input with `round`, `mode`, `adaptive`, `lastScore`; parse combined feedback+question (`parseAnswerFeedback`, tolerant); add `generateAnswerFeedback` for retries. Same Gemini/Groq/budget code path. Final-feedback prompt includes the round rubric. |
| lib/interview/store.ts | modify | Session doc: `round?`, `mode?`, `adaptive?`; turn data (`level?`, `feedback?`, `bestScore?`, `attempts?`); `createInterviewSession` accepts settings; new `recordTurnFeedback`/`updateBestScore`; `CompletedSessionScore` gets `mode`; `getCompletedSessionScores` maps mode default "real". |
| lib/interview/progress.ts | modify | `TrendPoint`/`ProgressSessionInput` get optional `mode`; `aggregateProgress` carries it; `SanitizedAnswerScore` unchanged. |
| lib/interview/jobReadyVerdict.ts | modify | Ignore points with `mode === "practice"`. |
| lib/interview/answerScoreStore.ts | modify | Doc gets `mode?`; `saveAnswerScores` takes mode; add optional `{ realOnly }` filter to `getAnswerScoresForUser` / `countAnswerScoresForUser` (missing mode counts as real). |
| lib/interview/sessionView.ts | modify | Detail view adds `round`, `mode`, per-turn `bestScore`. |
| lib/reportCard/snapshot.ts | modify | Filter practice sessions before verdict, `interviewsCount` and report data. |
| app/report-card-actions.ts | modify | Use real-only answers for `questionsCount` and skills. |
| app/interview-actions.ts | modify | `submitInterviewAnswer` returns `feedback` + `level` info in practice mode; new `retryInterviewAnswer`; validate enums; persist best score; practice answer scores saved with mode; `InterviewSummary`/`InterviewDetail` include round/mode. |
| app/api/interview/start/route.ts | modify | Parse/validate `round`, `mode`, `adaptive` (flag on only; flag off ignores them and uses technical/real/non-adaptive); pass to generator and store. |
| lib/featureFlags.ts | modify | Add `interview.roundsPractice`. |
| app/mock-interview/page.tsx | modify | Setup radio groups, "Starting level", adaptive checkbox, start button text; practice top-bar chips, feedback panel, retry/next; history round/mode labels. Keep existing structure; extract new UI to the files below. |
| app/mock-interview/RoundModePicker.tsx | create | Client component, two fieldset radio-card groups. |
| app/mock-interview/AnswerFeedbackPanel.tsx | create | Presentational feedback panel (aria-live polite). |
| app/mock-interview/__tests__/*.test.tsx, lib/interview/__tests__/*.test.ts, app/__tests__/interview-actions.*.test.ts | create/modify | See test.md. |
| FEATURE_FLAGS.md, MOCK_INTERVIEW_SETUP.md | modify | Document flag, practice vs real, cost behaviour, readiness rule. |

## Data Model
No migration. All new fields optional; missing values read as technical / real / adaptive false.
- `interviewSessions`: `round?: "technical"|"behavioral"|"system-design"|"hr"`, `mode?: "practice"|"real"`, `adaptive?: boolean`; `turns[i]` gains optional `level?: "easy"|"medium"|"hard"` (level the question was asked at), `feedback?: { score:number; right:string[]; missing:string[]; strong:string[] } | null`, `bestScore?: number`, `attempts?: number`. Feedback arrays are sanitised: plain text, <=200 chars/item, max 4 items.
- `interviewAnswerScores`: `mode?: "practice"|"real"`. No new index (queries still lead with `userId`).
Retry attempts overwrite `feedback` with the latest attempt and keep `bestScore = max(...)`; only the best attempt's score is stored as the per-question record. The answer text of the first attempt remains `turn.answer`; a retry replaces `answer` only when it becomes the best attempt (so the stored answer matches the stored score).

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| POST /api/interview/start (modify) | yes (`auth()`) | existing form fields + `round`, `mode`, `adaptive` ("true"/"false"); invalid values fall back to technical/real | existing JSON + `round`, `mode`, `adaptive`, `level` |
| submitInterviewAnswer (modify) | yes (`getCurrentUserId`) | `sessionId`, `answer` | `{success, done:false, question, feedback?: AnswerFeedback \| null, nextLevel?, level?}` or done + final feedback; one `enforceAiUse` + one generator call |
| retryInterviewAnswer (new) | yes | `sessionId`, `answer` (practice sessions only; rejects real mode or completed) | `{success, feedback: AnswerFeedback \| null, bestScore}`; one `enforceAiUse` + one feedback-only call |
| endInterviewEarly (modify) | yes | `sessionId` | unchanged; prompt carries the round rubric |
| getMyInterviewSessions / getMyInterviewDetail (modify) | yes | - | add `round`, `mode` (defaulted) |
| getMyInterviewProgress (modify) | yes | - | trend points carry `mode`; topic stats include practice answers |
Server-side enum validation (`parseRound`, `parseMode`) in the route and in the actions; an unknown value never reaches the prompt.

## UI
- Setup (client, existing page): `RoundModePicker` renders two `<fieldset><legend>` groups of radio cards (native `input type=radio` visually hidden with `peer`, label as the card, `min-h-11`), arrow-key navigation from native radios, dark slate/purple styling matching existing buttons (reuse existing classes so mono theme overrides apply). "Difficulty" label becomes "Starting level"; checkbox "Adapt difficulty to my answers" with hint. Submit text via `buildStartLabel(round, mode, duration)`: "Start technical practice · 30 min", "Start system design interview · 60 min", "Start HR round practice" style (label from `ROUNDS`).
- Interview screen: top bar chips (practice only; level chip only when adaptive). After a submit in practice mode, the next question is held back and `AnswerFeedbackPanel` is shown next to the conversation (role "region", `aria-live="polite"`, heading "Feedback on this answer", "N / 10", three lists, buttons). "Next question" reveals the held question; "Retry this question" re-enables the answer box with the same question. Null feedback shows "Feedback unavailable for this answer" plus only "Next question". Real mode renders exactly the current flow. When the flag is off the new UI is not rendered and no new fields are sent.
- History/detail: small labels "<Round> · Practice|Real".
- Server vs client: all changes are in the existing client page; new components are small client components (state-driven).

## Feature Flag / Env
New flag `interview.roundsPractice` in `lib/featureFlags.ts`: `process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE !== "false"` (default on, requires `interview.enabled`). Document in FEATURE_FLAGS.md and MOCK_INTERVIEW_SETUP.md; add to the admin flag dashboard list if flags are enumerated there (check `lib/featureFlagOverrides.ts`). Server code checks the env flag like the other interview actions. No new env vars.
Decisions: default mode Practice; practice answer scores feed topic stats and learning plan but not verdict/report card; retry does not move the adaptive level; the next question is not regenerated after a retry.
