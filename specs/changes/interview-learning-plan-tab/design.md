# Design: interview-learning-plan-tab

## Approach
Extend, don't duplicate. The existing `interviewInsights` document and `insightsGenerator.ts` remain the single plan. `generateLearningInsights` gains an optional second argument `weakTopics` (topic, average score, answer count, up to 3 lowest-scoring Q&A snippets). The prompt asks for items with `steps` (2-4 concrete actions), ranks weak topics high, and still grounds everything in supplied data. Output is sanitized (priority enum, max 8 items, steps trimmed to strings, max 4). Each item gets a stable `topicKey` (`normalizeTopicKey`).

A new server-action file `app/interview-learning-plan-actions.ts` (flag-gated, session-checked) loads the plan, generates it (collecting weak topics via `getCompletedSessionScores` + `getAnswerScoresForUser` + `aggregateProgress`, feedback via `getCompletedInterviewFeedbacks`, user topics via `getTopics` + `matchUserTopics`), merges `done` flags from the previous plan by `topicKey`, saves, and toggles one item's done flag. A new client `LearningPlanPanel.tsx` (modeled on `ProgressPanel`, lazy-loads when `active`) renders the plan. In `page.tsx` the Report-tab card and its state/handlers are kept only for the flag-off path; with the flag on, the Learning Plan tab replaces them. Staleness is computed as completed-session count (from `getMyInterviewSessions`-equivalent count query) greater than `basedOnSessionCount`.

Defaults chosen: flag default on (matches video/progress flags); no auto-regeneration; weak-topic data is optional so users with only legacy interviews still get a feedback-based plan; if progress tracking is off, the plan uses feedback only.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/featureFlags.ts | modify | add `interview.learningPlan` |
| lib/interview/insightsStore.ts | modify | extend `LearningTopic` (optional `topicKey`, `steps`, `done`, `averageScore`, `answerCount`); add `setInsightItemDone`; `saveUserInsights` accepts richer topics |
| lib/interview/insightsGenerator.ts | modify | optional `weakTopics` input, new prompt/parse for `steps`; remain backward compatible with existing callers |
| lib/interview/learningPlan.ts | create | pure helpers: `buildWeakTopicInput`, `mergeDoneState`, `isPlanStale`, `normalizeLegacyItems` |
| lib/interview/store.ts | modify | add `countCompletedSessions(userId)` (small count query) if not derivable from existing helpers |
| app/interview-learning-plan-actions.ts | create | `getMyLearningPlan`, `generateMyLearningPlan`, `setLearningPlanItemDone` |
| app/interview-actions.ts | modify | keep `getLearningInsights`/`generateMyLearningInsights` for flag-off path; no behaviour change |
| app/mock-interview/LearningPlanPanel.tsx | create | client panel |
| app/mock-interview/page.tsx | modify | `TabId` adds `"learningPlan"`; `showLearningPlan`; tab + panel; hide Report card when flag on; feedback button switches tab |
| FEATURE_FLAGS.md | modify | document flag |
| MOCK_INTERVIEW_SETUP.md | modify | "Learning Plan" section; note Report tab change |
| lib/interview/__tests__/learningPlan.test.ts, insightsGenerator.test.ts | create | see test.md |
| app/__tests__/interview-learning-plan-actions.test.ts | create | see test.md |
| app/mock-interview/__tests__/LearningPlanPanel.test.tsx, page.learningplan.test.tsx | create | see test.md |

All paths above except those marked create were verified to exist.

## Data Model
Collection `interviewInsights` (unchanged name and `_id == userId`). `topics[]` items:
`{ topic, reason, priority, topicKey?, steps?: string[], done?: boolean, averageScore?: number, answerCount?: number }`. New fields are optional, so legacy documents remain valid; readers derive `topicKey` via `normalizeTopicKey(topic)` and treat missing `done` as false. `overallSummary`, `basedOnSessionCount`, `generatedAt` unchanged. No migration.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getMyLearningPlan()` | yes (`getCurrentUserId`); flag `interview.learningPlan` | none | `{ plan: LearningPlanView \| null, completedSessionCount: number, stale: boolean }`; empty when signed out/flag off |
| `generateMyLearningPlan()` | yes; flag | none | `{ success: true, plan, ... } \| { success: false, error }`; errors if zero completed sessions; on failure nothing is saved |
| `setLearningPlanItemDone(topicKey, done)` | yes; flag | string, boolean | `{ success: boolean, error? }`; updates only the caller's doc |

`LearningPlanView` = existing `LearningInsightsSummary` shape with enriched items (each with `topicKey`, `done`, `steps`, optional `matchedTopic {id,title}`).

## UI
- `LearningPlanPanel` (client, `active` prop, lazy-load like `ProgressPanel`): states loading / empty (no interviews) / no plan (Generate) / plan. Header: summary, "x of y done", stale notice + Regenerate (or low-key Refresh). Items: checkbox, priority badge, topic (link to `/topics` match as Progress does), reason, score chip, steps list.
- `page.tsx`: tab id `learningPlan`, label "Learning Plan", rendered after Progress. Page stays a client component. With flag on, remove the Report card and swap the feedback-screen button for "View my learning plan" calling `setActiveTab("learningPlan")`. Flag-off path unchanged.

## Feature Flag / Env
New flag `interview.learningPlan`, env `NEXT_PUBLIC_FF_INTERVIEW_LEARNING_PLAN`, default on (`!== "false"`), requires `interview.enabled`. Documented in FEATURE_FLAGS.md and MOCK_INTERVIEW_SETUP.md. No new env vars; LLM keys/models come from `lib/interview/config.ts` (-> `lib/rag/config.ts`); weak threshold reuses `INTERVIEW_WEAK_SCORE_THRESHOLD`.
