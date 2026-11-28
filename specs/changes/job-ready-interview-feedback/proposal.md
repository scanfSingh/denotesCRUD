# Proposal: job-ready-interview-feedback

> Phase 2 of the "get job ready" vision. Phase 1 (`job-ready-cv-onboarding`, merged) stores the CV, generates the "From my CV" subject and topics (`source:"cv"`, `cvKey = normalizeTopicKey(title)`, `cvDescriptionHash`) and shows `JobReadyCard`. This change ties mock interviews back to those topics.

## Problem Statement
A user can now turn a CV into study topics, but the mock interview ignores them: questions are generated from the raw CV plus hand-typed skills, scores are grouped by whatever label the model invents, interview feedback never reaches the topic pages where the user studies, and nothing on home answers "how job-ready am I?". Phase 2 closes the loop: interview from the saved CV, score per CV skill, write feedback into the topic, and summarise readiness from real data.

## Goals
- Start an interview from the saved CV and its CV topics with no re-upload and no manual skills entry; keep the manual upload path.
- Score each answer against a CV topic so the Progress tab shows readiness per CV skill.
- After an interview, add dated feedback and tips to the matching CV topic pages without clobbering user edits, without duplicates, with bounded growth.
- Show a "How job-ready am I?" summary on home built only from real interview data.
- No new LLM calls: reuse the existing final evaluation call (extend its output) and existing Mongo data.

## Non-Goals
- Appending feedback to non-CV topics (decided: CV topics only, see design).
- New LLM providers/env vars, new per-topic LLM calls, regrading old sessions retroactively (old sessions have no per-answer feedback; they still count in scores).
- Multiple CVs, CV history, job-description matching.
- Changing the weak threshold, the learning plan, or revision-tip generation.
- Changing Phase 1 re-upload/tombstone semantics beyond the unedited-hash rule below.

## Decisions (defaults chosen)
- **CV precedence.** The saved CV is the default ("Keep current resume" is already the setup default). An uploaded file overrides for that session's questions, and, as today, also replaces the saved CV text (existing behaviour, unchanged). CV topics are the scoring taxonomy either way (they belong to the user, not the file). Topic titles seed `skills` only when the user typed none and did not upload a file. The setup screen states which CV is used and how many CV topics are in play.
- **Scoring.** Each answer maps to a CV topic by `cvKey` equality (`normalizeTopicKey(answer topic) === cvKey`), else whole-phrase match among CV topics only (same rules as `matchUserTopics`). Mapping is computed at read time against the user's current CV topics (nothing authoritative is stored), so deleting/adding CV topics later stays consistent. Unmatched answers remain "Other topics".
- **Feedback source.** Extend the existing final evaluation JSON: each `answerScores[]` entry may carry `feedback` and `tip` (short strings), only for the lowest-scoring answers (cap 12). Stored on `interviewAnswerScores`. Zero new LLM calls.
- **Append scope and default.** CV topics only (exact `cvKey`, then whole phrase among CV topics). On by default when the flag is on; per-user opt-out toggle in the Profile CV section.
- **Edited-vs-unedited.** Appending feedback does not count as a user edit: the Phase 1 "unedited" check hashes the description with the interview-feedback section stripped. A CV topic with only appended feedback is still deleted by "delete unedited topics" (the feedback goes with it; the interview history stays in the Progress tab). Any change to the user's own text still protects the topic.
- **Home cards.** `JobReadyCard`'s "done" state becomes the readiness summary when `jobReady.readinessSummary` is on (the summary includes the topics count, link to the subject and Replace CV). `InterviewProgressWidget` stays for trend and learning plan but drops its "Revise next" chips while the summary is shown, so topics-to-revise appear once.

## Acceptance Criteria
### (a) Interview from the saved CV
- [ ] With `jobReady.interviewFeedback` on and a saved CV, the setup screen on /mock-interview shows which CV is used (file name and "saved CV") and, when CV topics exist, "N CV topics will be covered"; it works with no file chosen and no skills typed.
- [ ] Starting with no file and blank skills, the new session's `skills` equal the user's CV topic titles (max 12, in CV order), and the interviewer prompt receives them as the preferred topic labels.
- [ ] If the user types skills, those are used as typed (CV topic titles are not injected into `skills`), and CV topics still act as the preferred scoring labels.
- [ ] If the user chooses a file, the start request uses that file's text for the session and the setup screen/result says so ("Using uploaded file: <name>"); the existing manual upload and "Keep current resume" paths behave exactly as before.
- [ ] With no saved CV and no file, starting still returns the existing 400 "Upload a resume file" error; with the flag off, behaviour is identical to today.
- [ ] The session stores the CV topic titles used (titles only), so later turns and the final evaluation use the same labels even if topics change mid-interview.

### (b) Per-CV-topic scores
- [ ] The final evaluation prompt lists the CV topic titles and tells the model to use them verbatim as `answerScores[].topic` where an answer fits one.
- [ ] An answer scored under a label equal (case/whitespace-insensitive) to a CV topic title is attributed to that topic; a label that contains or is contained in a CV title as a whole phrase is attributed to it; others are not.
- [ ] The Progress tab shows a "Your CV skills" section listing every CV topic with average score, answer count and weak flag, and "Not practised yet" for CV topics with no answers; non-CV topics still show in an "Other topics" list below; the existing trend chart and Revise next suggestions remain.
- [ ] Averages use the same recent-answers window and weak threshold (`getWeakThreshold`) as the existing Progress tab.
- [ ] With `progressTracking` off or the flag off, the Progress tab is unchanged.

### (c) Feedback and tips on topic pages
- [ ] After an interview completes (answer-driven or ended early) with the flag on, each CV topic that received answers gets an "Interview feedback" section at the end of its description, containing a dated block for that session: average score for the topic in the session, then the model's feedback and tip lines for those answers.
- [ ] The block carries the session id reference; running the append again for the same session replaces that block and never duplicates it.
- [ ] Only the feedback section is changed: the description text above it is byte-identical before/after; if the user edited the topic concurrently, the write is retried once against the new text or skipped, never overwriting.
- [ ] All model text is HTML-escaped (reusing `escapeHtml`), contains no markup, and per-string length is clamped.
- [ ] At most the last 5 session blocks are kept per topic (oldest removed), and one block holds at most 3 answers' feedback.
- [ ] The section survives a Tiptap load/save round trip (uses only h2, h3, p, ul/li, hr; recognised by its heading text, not by custom attributes).
- [ ] `scheduleUserContentReindex(userId)` is called once per completed interview when at least one topic changed.
- [ ] A user who turned the Profile toggle off ("Add interview feedback to my CV topics") gets no append; default is on.
- [ ] Non-CV topics are never modified.
- [ ] "Delete unedited CV topics" still deletes a CV topic whose only change is an appended feedback section, and keeps one whose own text was edited (with or without a feedback section).
- [ ] A failure in appending never changes the interview result, scores or the response to the user.

### (d) "How job-ready am I?" summary
- [ ] On home, when CV topics exist and `jobReady.readinessSummary` is on, the done state of the card is titled "How job-ready am I?" and shows: CV topics covered by at least one answer / total, average of the per-topic average scores (one decimal) or "No interviews yet", count of CV topics below the weak threshold, and up to 3 "Revise next" topics.
- [ ] Each revise-next topic links with `buildTopicsHref({ mode: "view", topicId })`; weak topics come first (lowest average), then not-yet-practised topics labelled "Not practised yet".
- [ ] A "Practise in a mock interview" CTA links to /mock-interview (when `interview.enabled`).
- [ ] No number is shown that is not computed from stored answers and CV topics; with no answers it shows 0 of N covered and no averages.
- [ ] The card keeps "Replace CV" and the link to the From my CV subject; Phase 1 working/partial/failed/no-CV states are unchanged.
- [ ] With the flag off (or progressTracking/interview off), the Phase 1 "CV topics ready" state is shown as before.
- [ ] `InterviewProgressWidget` hides its "Revise next" chips when the summary is shown; its trend and plan remain; the home never shows two revise-next lists.
- [ ] Loading shows a skeleton, a fetch error shows an inline retry and never blocks the rest of home.

### Cross-cutting
- [ ] Flags `jobReady.interviewFeedback` (`NEXT_PUBLIC_FF_JOB_READY_INTERVIEW`) and `jobReady.readinessSummary` (`NEXT_PUBLIC_FF_JOB_READY_SUMMARY`) exist, default on, appear in the admin flag dashboard, and gate UI and server paths. interviewFeedback requires `interview.enabled`, `interview.progressTracking`, `jobReady.cvOnboarding`, `topics.enabled`; readinessSummary requires the same four.
- [ ] No log line contains CV text, answers, questions, feedback, tips or topic HTML; logs carry ids, counts, lengths only.
- [ ] Every new action/query requires a session and filters by userId (and sessionId ownership via `getInterviewSession`).
- [ ] Dark home styling is consistent (slate-900 cards, slate-300 or lighter text on dark, never `text-slate-500` on dark), colours are solid (no gradient-only meaning), score status is never colour-only (text label present), focus rings visible, touch targets 44 px.
- [ ] `FEATURE_FLAGS.md` and `MOCK_INTERVIEW_SETUP.md` document the flags, data, and append behaviour.

## Background
Explored current behaviour:
- `app/api/interview/start/route.ts` reuses `getUserResume` when no file is sent and `saveUserResume(... source:"interview")` when one is; `skills` are comma-split user input; the generator gets `{resumeText, skills, role, difficulty, turns}`.
- `lib/interview/generator.ts` final prompt returns `answerScores: [{turn, topic, score}]` ("prefer the candidate's chosen skills as topic labels"); no per-answer feedback text exists today, only session-level summary/strengths/improvements.
- `app/interview-actions.ts` `persistAnswerScores` runs after `completeInterviewSession` in both `submitInterviewAnswer` (final turn) and `endInterviewEarly`, is flag-gated and failure-tolerant. `lib/interview/answerScoreStore.ts` upserts per `(sessionId, turnIndex)` with `$setOnInsert`, so a re-run never duplicates or overwrites rows.
- `lib/interview/progress.ts`: `normalizeTopicKey`, `aggregateProgress` (200 most recent answers, group by `topicKey`), `matchUserTopics`.
- `lib/jobReady/cvTopicStore.ts` `deleteUneditedCvTopics` compares `sha256Hex(description)` with `cvDescriptionHash`; `lib/jobReady/cvPlanner.ts` has `escapeHtml`, `sha256Hex`, `notesToHtml`.
- Tiptap (`app/components/RichTextEditor.tsx`) uses StarterKit, Link, Underline, TextAlign, Placeholder, Image: unknown elements/attributes (`<section>`, `data-*`) and comments are dropped on the first user save, so the Phase 1 outline's `data-interview-feedback` attribute marker would not survive; the marker must be heading text.
- Home: `SignedInHome` renders `JobReadyCard` (done state = "CV topics ready") and `InterviewProgressWidget` (latest score, trend, "Revise next" chips, learning plan); `useHomeData` has one source per card.
- `updateTopic` is the user edit path and already calls `scheduleUserContentReindex`.
