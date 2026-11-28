# Tasks: interview-progress-tracking

## Implementation Checklist
- [x] Add `interview.progressTracking` flag to `lib/featureFlags.ts` (`NEXT_PUBLIC_FF_INTERVIEW_PROGRESS !== "false"`).
- [x] Add `weakScoreThreshold` (`INTERVIEW_WEAK_SCORE_THRESHOLD`, default 6) to `lib/interview/config.ts`.
- [x] Create `lib/interview/progress.ts` with `normalizeTopicKey` and `sanitizeAnswerScores(raw, turns)`.
- [x] Add `aggregateProgress(sessions, answerScores, threshold)` to `lib/interview/progress.ts` (trend, topic stats, ranked weak suggestions, excludes score 0).
- [x] Add `matchUserTopics(suggestions, userTopics)` to `lib/interview/progress.ts`.
- [x] Extend `lib/interview/generator.ts`: feedback prompt asks for `answerScores`; `InterviewResult` feedback variant carries raw `answerScores`; `parseResult` passes it through tolerantly.
- [x] Create `lib/interview/answerScoreStore.ts` (`saveAnswerScores` idempotent, `getAnswerScoresForUser`, `getAnswerScoresForTopic`), all userId-scoped.
- [x] Add `getCompletedSessionScores(userId, limit)` to `lib/interview/store.ts`.
- [x] Create `lib/interview/revisionTipGenerator.ts` (Gemini primary, Groq fallback, via `interviewConfig`).
- [x] Persist answer scores in `submitInterviewAnswer` (`app/interview-actions.ts`), flag-gated and failure-tolerant.
- [x] Persist answer scores in `endInterviewEarly` (`app/interview-actions.ts`), skipping the score-0 fallback feedback.
- [x] Create `app/interview-progress-actions.ts` with `getMyInterviewProgress()` (auth + flag + topic linking via `getTopics()`).
- [x] Add `getMyRevisionTip(topic)` to `app/interview-progress-actions.ts` (auth + flag + topic must exist in user's data).
- [x] Create `app/mock-interview/ProgressPanel.tsx` (trend, topic breakdown, Revise next, tip button, empty/error states).
- [x] Add the flag-gated "Progress" tab to `app/mock-interview/page.tsx`.
- [x] Verify `app/components/FeatureFlagsProvider.tsx` surfaces the new flag; adjust only if needed.
- [x] Document the flag in `FEATURE_FLAGS.md`.
- [x] Document the feature and `INTERVIEW_WEAK_SCORE_THRESHOLD` in `MOCK_INTERVIEW_SETUP.md`.
- [x] Write tests per `test.md`; run `npx tsc --noEmit`, `npm test`, `npm run build`.

## Notes
- Order: config/flag -> pure helpers -> generator -> stores -> actions -> component -> page -> docs.
- Saving scores must never throw out of `submitInterviewAnswer`/`endInterviewEarly`; wrap in try/catch and `console.error`.
- Use `getCurrentUserId()` from `app/actions.ts` and scope every Mongo query by `new ObjectId(userId)`.
- Existing page tests mock `../../interview-actions` and `useFeatureFlags` (`{ interview: { enabled: true } }`); the new tab must tolerate `progressTracking` being undefined (treat as off) so those tests keep passing, and the new action module must be mocked in page tests.
- No new npm dependencies (inline SVG for the trend).
