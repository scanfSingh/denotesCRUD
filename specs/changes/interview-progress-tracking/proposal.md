# Proposal: interview-progress-tracking

## Problem Statement
Mock interviews currently produce a single overall score (1-10) and free-text strengths/improvements per session. There is no per-answer score, no view of how a user is improving over time, and no concrete pointer to what to revise. The existing cumulative "learning plan" (`interviewInsights`) is an LLM summary of feedback text; it is not backed by measurable per-topic data and does not link to the user's own notes. Users cannot tell whether they are getting better or which topics keep scoring low.

## Goals
- Persist a score for every answered question (with a short topic/skill label), scoped by user ID, in addition to the existing per-session score.
- Show a progress view: score trend across completed sessions, and a per-topic/skill breakdown (average score, number of answers).
- Derive revision suggestions from weak answers: topics whose answers score low, ranked by weakness, each linking to the user's matching topics where one exists.
- Offer an optional, on-demand LLM-generated revision tip per weak topic using the centralized Gemini/Groq config (Gemini primary, Groq fallback).
- Gate everything behind a new feature flag, documented in FEATURE_FLAGS.md.

## Non-Goals
- Backfilling per-answer scores for interviews completed before this change (they appear in the score trend only, not in the topic breakdown).
- Changing how interviews are run (question generation, duration, video/TTS) or the existing Report tab and learning plan.
- Sharing progress with friends, exports, or admin-wide analytics.
- Automatically creating topics or notes for the user.
- Re-scoring old answers with an LLM after the fact.
- Caching/persisting LLM revision tips (generated on demand only).

## Acceptance Criteria
- [ ] A new flag `interview.progressTracking` (env `NEXT_PUBLIC_FF_INTERVIEW_PROGRESS`, default on, `"false"` disables) exists in `lib/featureFlags.ts` and is documented in FEATURE_FLAGS.md.
- [ ] With the flag off, no per-answer scores are written, the Progress tab is not rendered, and the progress/tip server actions return an empty/disabled result; the interview itself behaves exactly as before.
- [ ] When an interview finishes (natural end, time up, or ended early with at least one answer) with the flag on, one score record per answered question is stored with userId, sessionId, turn index, question text, topic label, and an integer score 1-10.
- [ ] The final-evaluation prompt asks the model for per-answer scores and topic labels; malformed, out-of-range, or missing entries are sanitized (score clamped to 1-10, topic defaulting to "General", entries pointing at non-existent turns dropped) and never cause the interview to fail to complete.
- [ ] A "Progress" tab on /mock-interview (visible only when the flag is on) shows a chronological score trend of the user's completed sessions (date, role, score out of 10).
- [ ] The Progress tab shows a per-topic breakdown listing each topic with its average score and answer count, sorted weakest first.
- [ ] The Progress tab shows a "Revise next" list containing only topics whose average score is below the weak threshold (default 6, configurable via `INTERVIEW_WEAK_SCORE_THRESHOLD`) and that have at least one weak answer; each shows the topic name, its average, and a weak-answer count.
- [ ] A suggested topic whose label matches the title of one of the user's own topics (case-insensitive, whole-word/substring match) shows a link to that topic's page; topics with no match show no link.
- [ ] Each revision suggestion has a "Get a tip" button that requests an LLM tip for that topic (grounded in the user's weak questions/answers for it) and displays it; on provider failure an inline error is shown and the rest of the view is unaffected.
- [ ] An empty state is shown when the user has no completed sessions or no per-answer data yet.
- [ ] All progress data is scoped to the signed-in user; unauthenticated calls return empty/unauthorized and one user can never read another's scores.
- [ ] Sessions with a score of 0 (the early-end fallback with no evaluation) are excluded from the trend and averages.
- [ ] MOCK_INTERVIEW_SETUP.md documents the progress feature and the `INTERVIEW_WEAK_SCORE_THRESHOLD` env var.

## Background
- `app/api/interview/start/route.ts` creates a session in the `interviewSessions` collection (`lib/interview/store.ts`): one document per interview with `userId`, `turns: [{question, answer?}]`, and a `feedback` object `{summary, strengths, improvements, score}` written on completion.
- `app/interview-actions.ts` `submitInterviewAnswer` appends answers and, when `generateInterviewTurn` (`lib/interview/generator.ts`) returns `type: "feedback"`, calls `completeInterviewSession`. `endInterviewEarly` does the same (falling back to a score-0 feedback if the model returns a question) or `completeInterviewWithoutFeedback` when nothing was answered.
- The evaluator returns only an overall `score`; there is no per-answer score or topic tag today.
- `getMyInterviewSessions` already returns per-session `score` and `createdAt`, which is enough for the trend of existing sessions.
- `lib/interview/insightsGenerator.ts` / `insightsStore.ts` produce a cached per-user learning plan (`interviewInsights`, `_id == userId`) from feedback text; the Report tab in `app/mock-interview/page.tsx` uses `Tabs` (`app/components/Tabs.tsx`) with tabs `interview` and `report`.
- The user's topics come from `getTopics()` in `app/actions.ts` (`Topic.title`, scoped by userId); pages `/topics` and `/topics-view` exist.
- LLM config is centralized: `lib/interview/config.ts` re-exports `lib/rag/config.ts` Gemini/Groq settings; each interview module implements Gemini-primary / Groq-fallback itself.
