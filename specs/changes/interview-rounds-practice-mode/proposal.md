# Proposal: interview-rounds-practice-mode

## Problem Statement
The mock interview is one generic technical/behavioural mix with feedback only at the very end. Candidates cannot target a specific round (technical, behavioural, system design, HR) and cannot learn from each answer: no per-answer feedback, no retry. Difficulty is fixed for the whole session. Practice and "real" attempts also cannot be told apart, so low-stakes practice would pollute the "Job ready" verdict.

## Goals
- Let the user pick a round (Technical, Behavioral, System design, HR) that shapes question style and the final scoring rubric.
- Add Practice mode (score + what was right/missing/strong-answer after every answer, with retry) and keep Real interview as today.
- Optional adaptive difficulty, driven by the last answer's score, with the current level shown.
- Only Real interviews count towards the Job ready verdict and the report card; practice is stored and labelled in history.
- Keep AI cost flat: feedback and the next question in ONE call; a retry costs one extra call.

## Non-Goals
- Migrating old sessions (defaults are applied on read).
- Changing the end-of-interview feedback format or the Job ready threshold/window.
- Per-round verdicts or separate progress graphs per round.
- Changing duration options, CV upload/handling, video/voice panel.
- Persisting every retry attempt's full text beyond what is needed for best-score record (see design).

## Acceptance Criteria
- [ ] With the flag on, the setup screen shows a "Which round?" radio group (fieldset + legend) with Technical, Behavioral, System design, HR round and their descriptions; Technical is selected by default.
- [ ] The setup screen shows a "How do you want to practise?" radio group with Practice mode and Real interview and their descriptions; Practice mode is selected by default.
- [ ] The difficulty control is labelled "Starting level"; an "Adapt difficulty to my answers" checkbox (default checked) with the hint "(harder after strong answers, easier after weak ones)" is shown; duration and CV controls are unchanged.
- [ ] The start button reads like "Start technical practice · 30 min" (round + mode + duration reflected; real mode reads e.g. "Start technical interview · 30 min").
- [ ] The start request sends round, mode and adaptive; the server rejects/normalises values outside the round enum (technical|behavioral|system-design|hr) and mode enum (practice|real) to the defaults, and stores them on the session.
- [ ] The system prompt for each round contains that round's question style and scoring rubric (technical: correctness/depth/clarity; behavioral: STAR; system design: requirements/trade-offs/scale; HR: clarity/confidence).
- [ ] In practice mode, after each submitted answer the screen shows a feedback panel (aria-live polite) titled "Feedback on this answer" with "N / 10", "What you got right", "What was missing", "A strong answer would cover" (2-4 short items each), "Retry this question" and "Next question" buttons, and the note "Your best attempt is the one that counts."
- [ ] The per-answer feedback and the next question are produced by a single AI call (one `generateInterviewTurn` call per submitted answer); "Retry this question" costs exactly one additional feedback-only call.
- [ ] Every AI call (answer, retry, start, end) passes through `enforceAiUse(userId, "interview")` before generation.
- [ ] "Retry this question" lets the user answer the same question again, shows new feedback, and the best score across attempts is the one stored for that question.
- [ ] If the model returns malformed or missing feedback JSON, the panel shows "Feedback unavailable for this answer", the next question is still available, and the interview does not break.
- [ ] The top bar in practice mode shows chips "<Round> · Practice mode", "Question N", and (when adaptive) "Level: <current> -> next one harder/easier/same"; the current level is recorded per turn.
- [ ] With adaptive on, the next level is harder when the last score is >= 8, easier when <= 5, otherwise the same, clamped to easy/medium/hard. In Real mode the score is hidden (returned by the same AI call, never shown or stored as an answer score) and only steers the level.
- [ ] In Real mode there is no per-answer feedback and no retry; the interview behaves as today and final feedback is shown at the end. Practice mode also shows the final feedback at the end.
- [ ] Practice sessions never enter the Job ready verdict (`computeJobReadyVerdict`), the report-card snapshot (sessions, skills, question count) or the Job ready card/home verdict inputs; Real sessions still do.
- [ ] Practice answer scores still feed per-topic stats and the learning plan; they do not feed report card skills.
- [ ] History list and detail show the round and mode labels (practice sessions labelled "Practice").
- [ ] Sessions stored without round/mode/adaptive/level fields read as round "technical", mode "real", adaptive off and behave as before.
- [ ] With the feature flag off, the setup screen, API inputs and behaviour are exactly as today (no round/mode UI, real-mode flow, no feedback panel).
- [ ] Round and mode radios use fieldset/legend, are keyboard operable, have >= 44px targets, and use the dark slate theme styling that is safe under the mono theme.

## Background
- `app/mock-interview/page.tsx` (setup form, interview chat, feedback, past sessions/detail) posts multipart to `app/api/interview/start/route.ts`, then calls the `submitInterviewAnswer` server action in `app/interview-actions.ts` for each answer.
- `lib/interview/generator.ts` has a single `SYSTEM_PROMPT` and `generateInterviewTurn(input, isFinal)` returning either `{type:"question"}` or `{type:"feedback"}`; Gemini first, Groq fallback, spend metering and budget caps inside.
- `lib/interview/store.ts` persists sessions (`interviewSessions`); turns are `{question, answer?}`. `getCompletedSessionScores` feeds `aggregateProgress` (`lib/interview/progress.ts`), whose `trend` feeds `computeJobReadyVerdict` (`lib/interview/jobReadyVerdict.ts`) via `getMyInterviewProgress`, the home card and Progress tab; `app/report-card-actions.ts` calls `buildSnapshot` (`lib/reportCard/snapshot.ts`) with the same session scores and `countAnswerScoresForUser`.
- Per-answer scores live in `interviewAnswerScores` (`lib/interview/answerScoreStore.ts`) and feed topic stats, CV topic stats (`lib/jobReady/readiness.ts`), learning plan and revision tips.
- The interview flags live in the `interview` group of `lib/featureFlags.ts`; AI use is guarded by `enforceAiUse` in `lib/aiLimits/guard.ts`.
