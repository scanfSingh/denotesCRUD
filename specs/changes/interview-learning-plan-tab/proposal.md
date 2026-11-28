# Proposal: interview-learning-plan-tab

## Problem Statement
Mock Interview has a cumulative "learning plan" (collection `interviewInsights`), but it is buried at the bottom of the Report tab and is generated only from the free-text feedback (strengths / improvements) of each interview. It ignores the per-answer topic scores that the Progress tab now records, so it cannot say which topics are measurably weakest. It also has no concrete actions, no way to tick items off, and no hint that it is stale after a new interview. Users want a dedicated, actionable "Learning Plan" tab.

## Goals
- Add a "Learning Plan" tab to /mock-interview, after "Progress", gated by a new feature flag.
- Build the plan from both sources: weak topics from `interviewAnswerScores` (via `aggregateProgress` / `getWeakThreshold`) and the existing feedback text.
- Upgrade the existing `interviewInsights` plan (same collection, same generator module) rather than adding a second plan: each item gets concrete study steps, and the average score and answer count of its topic when known.
- Move the plan UI out of the Report tab into the new tab when the flag is on.
- Let users mark plan items done; done state survives regeneration for items whose topic still appears.
- Tell the user when new interviews were completed since the plan was generated, and offer "Regenerate plan".
- Reuse the Gemini-then-Groq config (`lib/interview/config.ts` -> `lib/rag/config.ts`); no new LLM env vars.

## Non-Goals
- Auto-regenerating the plan (LLM cost); regeneration is always user-triggered.
- Plan history or versioning (one current plan per user, as today).
- Scheduling, reminders, emails, or calendar dates.
- Creating topics/notes automatically from plan items (the existing link to a user's topic page is reused only).
- Changing how per-answer scores are produced or the Progress tab.

## Acceptance Criteria
- [ ] With `interview.enabled` and `interview.learningPlan` on, /mock-interview shows tabs Interview, Report, Progress (if enabled) and Learning Plan; with `interview.learningPlan` off the Learning Plan tab is absent.
- [ ] With the flag on, the Report tab no longer renders the "Your learning plan" card, and the feedback screen's "Update my learning plan" button is replaced by one that opens the Learning Plan tab. With the flag off, both remain exactly as today.
- [ ] A user with no completed interviews sees an empty state explaining to finish an interview first, and no Generate button.
- [ ] A user with completed interviews but no saved plan sees a "Generate plan" button; clicking it shows a loading state, then the plan.
- [ ] The plan shows an overall summary and a list of items ordered high, medium, low priority; each item shows topic, reason, priority badge and 2-4 concrete study steps.
- [ ] Items derived from weak topics show the topic's average score (out of 10) and answer count; the generation input includes topics below the weak threshold with their lowest-scoring answers, and those topics are ranked high priority.
- [ ] When a weak-topic item's label matches the title of one of the user's own topics, the item links to that topic (same matching as Progress).
- [ ] Each item has a checkbox "Mark done" that persists (reload keeps it); done items are visually de-emphasised and a "x of y done" count is shown.
- [ ] Regenerating keeps the done state of items whose normalized topic key matches an item in the new plan.
- [ ] If more interviews have been completed than `basedOnSessionCount`, a "New interviews since this plan" notice is shown with a Regenerate button; otherwise only a low-key "Refresh" is shown.
- [ ] Plans saved before this change (no steps/ids/done) still render, with items not done and no steps.
- [ ] If generation fails, an error message is shown and the previous plan stays visible and saved.
- [ ] All new server actions return empty/unauthorized results for a signed-out user and read/write only the signed-in user's documents; they refuse when `interview.learningPlan` is off.
- [ ] `NEXT_PUBLIC_FF_INTERVIEW_LEARNING_PLAN` is documented in FEATURE_FLAGS.md and MOCK_INTERVIEW_SETUP.md, and the flag appears in the admin flag dashboard (automatic via `listToggleableFlags`).

## Background
- `lib/interview/insightsStore.ts` owns collection `interviewInsights` (one doc per user, `_id == userId`: `overallSummary`, `topics[{topic, reason, priority}]`, `basedOnSessionCount`, `generatedAt`).
- `lib/interview/insightsGenerator.ts` `generateLearningInsights(sessions)` builds a prompt only from feedback strengths/improvements; Gemini first, Groq fallback.
- `app/interview-actions.ts` exposes `getLearningInsights()` and `generateMyLearningInsights()`; `app/mock-interview/page.tsx` loads/generates insights and renders the card inside the Report panel (about lines 905-960), plus an "Update my learning plan" button on the feedback screen (about line 983).
- The Progress tab (`app/mock-interview/ProgressPanel.tsx`, `app/interview-progress-actions.ts`, `lib/interview/progress.ts`, `lib/interview/answerScoreStore.ts`) already computes weak topics and user-topic matching. Tabs are driven by `TabId` and the `Tabs` component; `showProgress` follows the pattern for a flag-gated tab.
