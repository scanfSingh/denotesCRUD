# Tasks: job-ready-cv-onboarding

## Implementation Checklist
Types and flags
- [x] Add `jobReady.cvOnboarding` (`NEXT_PUBLIC_FF_JOB_READY_CV !== "false"`) to `lib/featureFlags.ts`
- [x] Create `lib/jobReady/config.ts` with the constants (max topics 12, batch 3, cooldown 30 s, daily cap 10, lock TTL, notes cap, subject title)
- [x] Create `lib/jobReady/types.ts` (`CvPlanItem`, `JobReadyStateDoc`, `JobReadyView`)
- [x] Add optional `source` / `cvKey` fields to `Topic` and `source` to `Subject` in `app/actions.ts` and pass them through the `getTopics`, `getTopic`, `getSubjects`, `getSubject` mappings

Data layer
- [x] Extend `lib/interview/resumeStore.ts` (`sizeBytes`, `contentHash`, `source`; add `deleteUserResume`); keep existing callers compiling
- [x] Create `lib/jobReady/cvPlanner.ts` (pure: prompts, `parsePlan`, `parseNotes`, `notesToHtml` with escaping)
- [x] Create `lib/jobReady/llm.ts` (Gemini then Groq via `interviewConfig`, no new env vars, `logWarn` on Gemini quota, `logError` otherwise, never log prompt/response)
- [x] Create `lib/jobReady/stateStore.ts` (state doc, dismissal, rate limit, lock, plan and item updates)
- [x] Add `scrubSessionResumeCopies(userId)` to `lib/interview/store.ts` (user-scoped `updateMany` clearing `resumeText` and `resumeFileName`, returns modified count, no content logged)
- [x] Add tombstone helpers to `lib/jobReady/stateStore.ts` (`addDismissedCvKey` with `$addToSet` capped at 200, `getDismissedCvKeys`, `clearDismissedCvKeys`)
- [x] Create `lib/jobReady/cvTopicStore.ts` (`ensureCvSubject`, `insertCvTopic` skipping existing and tombstoned `cvKey`s, `listCvTopics`, `deleteUneditedCvTopics`, one `scheduleUserContentReindex` per batch)

Server actions and routes
- [x] Create `app/job-ready-actions.ts` with `getJobReadyState` (no CV text in the result)
- [x] Add `dismissCvPrompt` and `restoreCvPrompt` to `app/job-ready-actions.ts`
- [x] Add `deleteMyCv({ deleteTopics, scrubPastInterviews })` to `app/job-ready-actions.ts` (delete resume, clear generation and tombstones, optionally remove unedited CV topics (no tombstones) and empty subject, optionally scrub past interview copies, log counts only, revalidate `/topics` and `/`)
- [x] Add `restoreSkippedCvTopics()` to `app/job-ready-actions.ts`
- [x] Modify `deleteTopic` in `app/actions.ts` to record a tombstone for `source:"cv"` topics after a successful delete (failure must not fail the delete)
- [x] Include `skippedCount` in `getJobReadyState`
- [x] Create `app/api/job-ready/cv/route.ts` (`POST`: auth, flag, size/type/magic-byte validation, parse, save, rate limit, plan, create subject; `runtime = "nodejs"`, `maxDuration = 60`)
- [x] Create `app/api/job-ready/cv/generate/route.ts` (`POST`: lock, process up to 3 pending items, persist state, retry plan when `plan_failed`)

Components
- [x] Create `app/components/home/useCvUpload.ts` (client validation, upload, generate loop, retry, resume-on-mount)
- [x] Create `app/components/home/JobReadyCard.tsx` with all six states and accessibility attributes
- [x] Wire `jobReady` source into `app/components/home/useHomeData.ts`
- [x] Render `JobReadyCard` in `app/components/home/SignedInHome.tsx` between `GreetingRow` and `StatTiles`
- [x] Create `app/profile/CvSection.tsx` (status, replace, delete dialog with keep/delete-topics choice and the unchecked "Also remove my CV text from past mock interviews" checkbox plus copy about past copies, "Restore skipped topics", restore prompt)
- [x] Add `CvSection` to `app/profile/page.tsx`
- [x] Add the dismissed-and-no-CV banner to `app/mock-interview/page.tsx` (interview flag on only)

Docs
- [x] Document `NEXT_PUBLIC_FF_JOB_READY_CV` in `FEATURE_FLAGS.md`
- [x] Document the CV flow, stored data and delete behaviour (including past-session copies) in `MOCK_INTERVIEW_SETUP.md`

## Notes
- Order matters: types and flag, then `resumeStore`, then planner/llm/stores, then actions and routes, then UI.
- The scrub checkbox must default to unchecked; scrubbing must filter by the session user id only.
- Do not store the uploaded file; do not log CV text, filenames or generated notes anywhere.
- Insert topics through the Mongo layer (`cvTopicStore`), not `createTopic` (it takes `FormData`), but keep `scheduleUserContentReindex`.
- Generated HTML must escape all model text; never insert raw model output as HTML.
- Existing `app/api/interview/start/route.ts` saves resumes too; pass `source: "interview"` there. Do not change its behaviour otherwise.
- Verify `maxDuration` is honoured on the new route files; if the planner step proves too slow in practice, split plan into its own route rather than raising caps.
- Phase 2 (`job-ready-interview-feedback`) is a separate spec; do not start it here.
