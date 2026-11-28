# Tasks: job-ready-interview-feedback

## Implementation Checklist
### Types and flags
- [x] Add `jobReady.interviewFeedback` and `jobReady.readinessSummary` to `lib/featureFlags.ts` (envs `NEXT_PUBLIC_FF_JOB_READY_INTERVIEW`, `NEXT_PUBLIC_FF_JOB_READY_SUMMARY`, default on).
- [x] Create `lib/jobReady/gates.ts` with `isInterviewFeedbackEnabled()` and `isReadinessSummaryEnabled()` applying the four dependencies.
- [x] Add `feedbackAppend: boolean` to `JobReadyView` (`lib/jobReady/types.ts`, `DISABLED_VIEW`) and fill it in `lib/jobReady/view.ts`.
- [x] Extend `lib/interview/progress.ts`: export `containsWholePhrase`; `SanitizedAnswerScore` optional `feedback`/`tip` with clamping and tag stripping in `sanitizeAnswerScores`; optional `cvTopics`/`otherTopics` on `ProgressView`.

### Pure logic (lib)
- [x] Create `lib/jobReady/cvMatch.ts` (`matchCvTopics`, `groupAnswersByCvTopic`).
- [x] Create `lib/jobReady/readiness.ts` (`buildReadiness`, `ReadinessView`, `CvTopicStat`, next-3 ranking).
- [x] Create `lib/jobReady/feedbackSection.ts` (`buildFeedbackBlock`, `upsertFeedbackBlock`, `trimFeedbackBlocks`, `stripInterviewFeedback`, `isCvTopicUnedited`, constants `MAX_FEEDBACK_SESSIONS = 5`, `MAX_ANSWERS_PER_BLOCK = 3`).
- [x] Update `deleteUneditedCvTopics` in `lib/jobReady/cvTopicStore.ts` to use `isCvTopicUnedited`; add `listCvTopicsForMatching`.

### Data layer
- [x] `lib/interview/answerScoreStore.ts`: persist `feedback`/`tip`, add `getAnswerScoresForSession(userId, sessionId)`.
- [x] `lib/interview/store.ts`: `cvTopicTitles` on `InterviewSessionDoc` and `createInterviewSession`.
- [x] `lib/jobReady/stateStore.ts`: `getFeedbackAppendEnabled` / `setFeedbackAppendEnabled`.
- [x] Create `lib/jobReady/feedbackStore.ts` (`appendInterviewFeedback`, optimistic write with one retry, one reindex, counts-only logging).
- [x] `lib/interview/generator.ts`: `cvTopics` input, preferred-labels prompt lines, `feedback`/`tip` schema (cap 12 lowest-scoring).

### Server actions / API
- [x] `app/api/interview/start/route.ts`: CV topic seeding rules, store `cvTopicTitles`, return `resumeSource` and `cvTopicCount` (flag gated; flag off = identical behaviour).
- [x] `app/interview-actions.ts`: pass `cvTopics` to the generator in both generate calls; call `appendInterviewFeedback` after `persistAnswerScores` in `submitInterviewAnswer` and `endInterviewEarly`, wrapped so it never throws.
- [x] `app/interview-progress-actions.ts`: add `cvTopics`/`otherTopics` to `getMyInterviewProgress` when `interviewFeedback` is enabled.
- [x] `app/job-ready-actions.ts`: add `getReadinessSummary()` and `setInterviewFeedbackAppend(enabled)`.

### Components
- [x] Create `app/components/home/ReadinessSummary.tsx`.
- [x] `app/components/home/useHomeData.ts`: add flag-gated `readiness` source.
- [x] `app/components/home/JobReadyCard.tsx`: done state renders `ReadinessSummary` when readiness is enabled; other states untouched.
- [x] `app/components/InterviewProgressWidget.tsx`: `hideRevise` prop.
- [x] `app/components/home/SignedInHome.tsx`: wire readiness source and `hideRevise`.
- [x] `app/mock-interview/ProgressPanel.tsx`: "Your CV skills" and "Other topics" sections.
- [x] `app/mock-interview/page.tsx`: CV-used copy, CV topic count, upload-override copy.
- [x] `app/profile/CvSection.tsx`: feedback-append toggle and delete dialog copy.

### Docs
- [x] `FEATURE_FLAGS.md`: both flags, dependencies, defaults.
- [x] `MOCK_INTERVIEW_SETUP.md`: CV-seeded interviews, per-CV scoring, feedback section format, opt-out, hash semantics, stored fields.

## Notes
- Order matters: pure modules and `feedbackSection` first (everything else depends on them), then stores, then actions, then UI.
- The marker must be heading text (h2/h3/hr/p/ul only). Do not use `<section>`, `data-*` or comments: Tiptap strips them. If practical, add a test that round-trips a built description through a Tiptap editor instance with the same StarterKit config; otherwise assert only the allowed tag set and record the gap in test.md.
- `containsWholePhrase` is currently module-private in `lib/interview/progress.ts`; export it rather than copying the regex.
- Old sessions have no `feedback`/`tip`: blocks for them contain only the average score line, or are skipped when a topic has no feedback text (decision: skip the block when there is no feedback or tip, but still count the scores).
- `appendInterviewFeedback` must run only after answer scores are saved, and must be a no-op when the opt-out is set, the flag is off, or no CV topic matched.
- Do not remove `insertCvTopicsBatch` (Phase 1 follow-up note) in this change.
- Never log answers, feedback, tips, CV text, titles or HTML.
