# Tasks: interview-learning-plan-tab

## Implementation Checklist
- [x] Add `interview.learningPlan` flag (`NEXT_PUBLIC_FF_INTERVIEW_LEARNING_PLAN !== "false"`) to `lib/featureFlags.ts`
- [x] Extend `LearningTopic` in `lib/interview/insightsStore.ts` with optional `topicKey`, `steps`, `done`, `averageScore`, `answerCount`
- [x] Update `saveUserInsights` in `lib/interview/insightsStore.ts` to persist the richer topics
- [x] Add `setInsightItemDone(userId, topicKey, done)` to `lib/interview/insightsStore.ts` (user-scoped update)
- [x] Add `countCompletedSessions(userId)` to `lib/interview/store.ts`
- [x] Create `lib/interview/learningPlan.ts` with `normalizeLegacyItems`, `mergeDoneState`, `isPlanStale`
- [x] Add `buildWeakTopicInput` to `lib/interview/learningPlan.ts` (weak topics + up to 3 lowest-scoring answers each)
- [x] Update `lib/interview/insightsGenerator.ts` prompt and `parseResult` to accept optional `weakTopics` and return sanitized `steps` (max 4) and `topicKey`
- [x] Create `app/interview-learning-plan-actions.ts` with `getMyLearningPlan` (flag + session checked)
- [x] Add `generateMyLearningPlan` (weak topics + feedback, user-topic matching, done-state merge, save) to that file
- [x] Add `setLearningPlanItemDone` to that file
- [x] Create `app/mock-interview/LearningPlanPanel.tsx` (loading, empty, generate, plan, stale notice, error, done checkboxes)
- [x] Wire the tab into `app/mock-interview/page.tsx` (`TabId`, `showLearningPlan`, tab entry, panel)
- [x] Hide the Report-tab "Your learning plan" card and swap the feedback-screen button when the flag is on in `app/mock-interview/page.tsx`
- [x] Document the flag in `FEATURE_FLAGS.md`
- [x] Add a "Learning Plan" section to `MOCK_INTERVIEW_SETUP.md` and update the Report-tab description
- [x] Write the tests listed in `test.md`

## Notes
- Order: types/store -> pure helpers -> generator -> actions -> panel -> page -> docs -> tests.
- Keep `getLearningInsights`/`generateMyLearningInsights` working: the flag-off path and existing page tests depend on them.
- Do not auto-generate on tab open; only on user click.
- Generation must not overwrite the saved plan if the LLM call throws.
- Admin flag dashboard picks the flag up automatically from `featureFlags`.
