# Test Plan: interview-learning-plan-tab

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Tab shown only when flag on | Learning Plan tab role present with flag on, absent with flag off | app/mock-interview/__tests__/page.learningplan.test.tsx | interview-actions, interview-progress-actions, learning-plan-actions, featureFlags provider |
| 2 | Report card moved / button swapped | Flag on: no "Your learning plan" in Report, feedback button switches to the tab; flag off: old card and button present | app/mock-interview/__tests__/page.learningplan.test.tsx, page.test.tsx (existing, must stay green) | same |
| 3 | Empty state for no interviews | Explanatory text, no Generate button | app/mock-interview/__tests__/LearningPlanPanel.test.tsx | learning-plan-actions |
| 4 | Generate flow | Click Generate -> loading text -> plan rendered | LearningPlanPanel.test.tsx | learning-plan-actions |
| 5 | Plan content and ordering | Summary, badges, reason, steps; high before medium before low | LearningPlanPanel.test.tsx | learning-plan-actions |
| 6 | Weak-topic score and ranking | Score chip shown; generator prompt contains weak topics and sample answers; weak topics returned as high | lib/interview/__tests__/insightsGenerator.test.ts, learningPlan.test.ts | fetch, openai |
| 7 | User-topic link | Matched item renders link to topic | LearningPlanPanel.test.tsx; app/__tests__/interview-learning-plan-actions.test.ts | actions getTopics, mongodb |
| 8 | Mark done persists | Checkbox calls setLearningPlanItemDone(topicKey, true), count updates; store update filtered by userId and topicKey | LearningPlanPanel.test.tsx; lib/interview/__tests__/insightsStore.test.ts (new) | mongodb |
| 9 | Done preserved on regenerate | mergeDoneState keeps done for matching topicKey, drops for removed items | lib/interview/__tests__/learningPlan.test.ts | none |
| 10 | Staleness notice | isPlanStale true when completed count > basedOnSessionCount; panel shows notice + Regenerate only then | learningPlan.test.ts; LearningPlanPanel.test.tsx | learning-plan-actions |
| 11 | Legacy plans render | normalizeLegacyItems adds topicKey, done=false, steps=[]; panel renders without steps | learningPlan.test.ts; LearningPlanPanel.test.tsx | none |
| 12 | Generation failure keeps old plan | Generator rejects -> action returns error, saveUserInsights not called; panel shows error and old plan | interview-learning-plan-actions.test.ts; LearningPlanPanel.test.tsx | generator, mongodb stores |
| 13 | Auth and flag gating | Signed out -> empty/Unauthorized, no DB calls; flag off -> refused; queries scoped to user id | app/__tests__/interview-learning-plan-actions.test.ts | @/lib/auth or getCurrentUserId, featureFlags, stores |
| 14 | Flag documented / in dashboard | `listToggleableFlags()` includes `interview.learningPlan`; default true | lib/__tests__/featureFlags.test.ts | none |

## Notes
- FEATURE_FLAGS.md / MOCK_INTERVIEW_SETUP.md content (second half of criterion 14) and the visual de-emphasis of done items cannot be meaningfully unit-tested; the reviewer should verify docs by reading and record styling as a gap (class assertion may be added optionally).
- Never call real Gemini/Groq/Mongo; mock `fetch` and `openai` as in lib/interview/__tests__/generator.test.ts.
- Existing page tests (page.test.tsx, page.progress.test.tsx, page.video.test.tsx) mock `getLearningInsights`/`generateMyLearningInsights`; they must stay green, so add the new actions module to their mocks only if the page imports it unconditionally.
