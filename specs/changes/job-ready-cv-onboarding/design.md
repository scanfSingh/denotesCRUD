# Design: job-ready-cv-onboarding

## Approach
Reuse `userResumes` as the single CV store (extracted text only, no file bytes) and add a small per-user state document, `jobReadyState`, that holds the prompt dismissal, rate-limit counters and the step-wise generation plan. Generation is split into short, independently retryable server steps so each stays well within Vercel's 60 s function limit: (1) the upload route parses and saves the CV, then makes one small LLM call that plans up to 12 items (`{title, kind}`) and creates the "From my CV" subject; (2) the client then calls a generate route repeatedly, each call writing study notes for up to 3 pending items (one LLM call per item, run sequentially) and inserting the topics. State is persisted after every step, so a refresh, timeout or failure resumes exactly where it stopped and partial results are kept.

CV-generated topics are ordinary `topics` documents with two extra fields, `source: "cv"` and `cvKey` (= `normalizeTopicKey(title)` from `lib/interview/progress.ts`), plus `cvDescriptionHash` so we can tell later whether the user edited the notes. The subject carries `source: "cv"` and is looked up by that marker, so re-upload never creates a second subject. Re-upload policy: **add only**. Items whose `cvKey` already exists are skipped (user-edited or not), new items are added, nothing is deleted or overwritten. This is the safest policy for user edits and for Phase 2's appended interview feedback.

The home dashboard gets a `JobReadyCard` (client component) driven by a new `getJobReadyState` source in `useHomeData`. Profile gets a `CvSection`; the mock interview setup shows a restore banner when the prompt is dismissed and no CV exists.

## Decisions on the design concerns
- **Storage.** `userResumes` (`_id` = userId) is extended with `sizeBytes`, `contentHash` (sha256 of extracted text), `source: "home" | "interview"`. Only extracted, clamped text (20,000 chars) and the filename are kept; the original file is never persisted. Limits for the CV flow: PDF or DOCX only (the `.txt` path in `parseResumeFile` stays for the interview screen but the new route rejects it), max 5 MB via `interviewConfig.maxResumeBytes`, and a magic-byte sanity check (`%PDF-` / `PK`) in addition to name/MIME. Parsing reuses `parseResumeFile` and needs `export const runtime = "nodejs"`.
- **Privacy.** Never log CV text, notes or filenames; log only user id, counts, lengths, status codes (`lib/logger.ts` redacts the `resume` key, but do not rely on it). The planner and notes prompts instruct the model to omit contact details and personal identifiers. Users can replace (upload again) or delete the CV. Delete removes the `userResumes` doc and the `jobReadyState` generation plan, then, by user choice, either keeps all generated topics (default) or removes only unedited CV topics (hash match) and the subject when empty. Past interviews: `interviewSessions` keeps its own copy of `resumeText` and `resumeFileName`. The delete dialog has a second, independent, unchecked-by-default checkbox, "Also remove my CV text from past mock interviews". Checked: `scrubSessionResumeCopies(userId)` in `lib/interview/store.ts` runs `updateMany({ userId: new ObjectId(userId) }, { $set: { resumeText: "", resumeFileName: "" } })` (fields stay present so `InterviewSessionDoc` typing holds), applied to every status. Scores (`interviewAnswerScores`), turns, answers, feedback and progress are untouched. An in-progress interview at that moment continues with its selected skills but no resume context, which the dialog warns about. Only the modified count is logged. Unchecked: nothing changes, and the dialog and Profile section state "Past mock interviews keep a copy of your CV text." `GET /api/interview/resume` and `getMyInterviewDetail` already exclude resume text, so no other read paths change.
- **Idempotency.** `cvKey` match, add-only, single `source:"cv"` subject (see Approach). **Tombstones.** `jobReadyState.dismissedCvKeys: string[]` (capped at 200, `$addToSet`) records the `cvKey` of every CV topic the user deletes. `deleteTopic` in `app/actions.ts` reads the topic first; after a successful delete, if it has `source:"cv"` and a `cvKey`, it adds the key via `addDismissedCvKey(userId, cvKey)` (failure is logged and never fails the delete). Because `deleteTopic` is the one delete path, Topics page and any other caller are covered. Planning and `insertCvTopic` skip keys in `dismissedCvKeys`, and the plan marks them `skipped`. Decision on bulk delete: "Delete CV + delete unedited topics" does NOT add tombstones (the user is wiping the CV; a fresh CV should regenerate), and `deleteMyCv` also clears any existing `dismissedCvKeys` since the user is starting over. Deleting the subject does not tombstone anything. Clearing: cheap, so in scope. Profile `CvSection` shows "Restore skipped topics (N)" when N > 0, calling `restoreSkippedCvTopics()`, which empties `dismissedCvKeys`; the next generation (Replace CV or Create topics) recreates them. Concurrent generation is guarded by `generation.lockedAt` (stale after 2 minutes) so double-clicks or two tabs cannot double-insert; inserts are additionally guarded by a unique partial index recommendation on `{ userId, cvKey }` where `source = "cv"`.
- **Generation.** Cap 12 items (constant `MAX_CV_TOPICS` in `lib/jobReady/config.ts`), batches of 3 per request, notes capped at about 900 characters and 4 to 6 bullets per item. Provider order is Gemini then Groq, matching the other generators; a Gemini quota error is a `logWarn` and falls back. Rate limits: 30 s cooldown between uploads and 10 uploads per user per day (stored in `jobReadyState`), returning 429 with a friendly message. Failures: item-level (`status: "failed"`, others continue); plan-level (`status: "plan_failed"`, CV stays saved, retry re-plans from stored text).
- **Matching (groundwork).** `cvKey` is `normalizeTopicKey(title)`, the same key `aggregateProgress` groups answers by, so Phase 2 maps by key equality first, then the existing whole-phrase rules of `matchUserTopics`.
- **Feedback appending (Phase 2).** Marker-delimited `<section data-interview-feedback>` blocks with a dated heading and a `data-session-id` attribute for per-session dedupe; user text outside the section is never rewritten. Not built here.
- **Readiness metrics (Phase 2).** Real data only (see proposal). Phase 1 shows only counts that exist: number of CV topics and generation status.
- **Feature flags.** New `jobReady.cvOnboarding` (`NEXT_PUBLIC_FF_JOB_READY_CV`, default on: `!== "false"`). Requires `topics.enabled`; does not require `interview.enabled` or `progressTracking`, so Phase 1 works with the interview off (the mock interview banner only renders when the interview is on). The card is also hidden when neither `GEMINI_API_KEY` nor `GROQ_API_KEY` is set (`aiConfigured: false` in the state response). Server-side checks use the static flag, like the existing interview actions.
- **Accessibility and UI.** See UI section.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/featureFlags.ts` | modify | Add `jobReady: { cvOnboarding }` group. Auto-appears in admin dashboard via `listToggleableFlags`. |
| `lib/jobReady/config.ts` | create | Constants: `MAX_CV_TOPICS = 12`, `BATCH_SIZE = 3`, cooldown (30 s), daily cap (10), lock TTL (2 min), notes length cap, subject title "From my CV". |
| `lib/jobReady/types.ts` | create | `CvItemKind`, `CvPlanItem`, `JobReadyState`, `JobReadyView` (client-safe shape). |
| `lib/jobReady/cvPlanner.ts` | create | Pure: `buildPlannerPrompt`, `parsePlan` (validate/clamp/dedupe by `cvKey`, cap 12, drop junk), `buildNotesPrompt`, `parseNotes`, `notesToHtml` (HTML-escaped `<p>`/`<ul><li>`). No I/O. |
| `lib/jobReady/llm.ts` | create | `generateJsonText(system, user)`: Gemini primary, Groq fallback from `interviewConfig`; same pattern as `lib/interview/revisionTipGenerator.ts`. No new env vars. |
| `lib/jobReady/stateStore.ts` | create | Mongo access to `jobReadyState`: `getState`, `setDismissed`, `startUpload` (cooldown/daily-cap check), `savePlan`, `markItem`, `acquireLock`/`releaseLock`, `clearGeneration`. All filtered by user id. |
| `lib/interview/store.ts` | modify | Add `scrubSessionResumeCopies(userId)` (user-scoped `updateMany`, returns modified count). |
| `lib/jobReady/cvTopicStore.ts` | create | Direct Mongo inserts (not `FormData`): `ensureCvSubject`, `insertCvTopic` (skips existing `cvKey`), `listCvTopics`, `deleteUneditedCvTopics`. Calls `scheduleUserContentReindex` once per batch, not per topic. |
| `lib/interview/resumeStore.ts` | modify | Extend `UserResumeDoc` and `saveUserResume` with `sizeBytes`, `contentHash`, `source`; add `deleteUserResume(userId)`. Existing signature stays backward compatible (new fields optional). |
| `app/api/job-ready/cv/route.ts` | create | `POST` multipart: auth, flag, validate, parse, save, plan, create subject; `export const runtime = "nodejs"`, `maxDuration = 60`. Returns `JobReadyView`. |
| `app/api/job-ready/cv/generate/route.ts` | create | `POST`: auth, flag, lock, take next up to 3 pending items, write notes, insert topics, persist state, return `JobReadyView`. Also re-plans when `plan_failed`. `maxDuration = 60`. |
| `app/job-ready-actions.ts` | create | `"use server"`: `getJobReadyState()`, `dismissCvPrompt()`, `restoreCvPrompt()`, `deleteMyCv({ deleteTopics, scrubPastInterviews })`, `restoreSkippedCvTopics()`. Auth via `getCurrentUserId()`. |
| `app/actions.ts` | modify | `deleteTopic`: read the topic's `source`/`cvKey` before deleting and record a tombstone after success (must not fail the delete). Also add optional `source?: "cv"` and `cvKey?: string` to `Topic`, `source?: "cv"` to `Subject`; pass them through in `getTopics`, `getTopic`, `getSubjects`, `getSubject` mappings. `createTopic`/`createSubject` unchanged. |
| `app/components/home/JobReadyCard.tsx` | create | Client component: states below. |
| `app/components/home/SignedInHome.tsx` | modify | Render `JobReadyCard` between `GreetingRow` and `StatTiles`, only when flags allow. |
| `app/components/home/useHomeData.ts` | modify | Add `jobReady` source via `getJobReadyState` (flag-gated; `idle` when off); expose reload. |
| `app/profile/page.tsx` | modify | Add "Career / CV" section (`CvSection`): status, replace, delete (dialog with keep/delete-topics choice and the unchecked "Also remove my CV text from past mock interviews" checkbox, with copy stating that unchecked means past interviews keep a copy), "Restore skipped topics (N)", restore prompt. |
| `app/profile/CvSection.tsx` | create | Client component for the above; reuses the upload hook. |
| `app/components/home/useCvUpload.ts` | create | Client hook: validate file client-side, POST upload, loop generate calls, expose `{ status, done, total, error, retry }`. Shared by card and profile. |
| `app/mock-interview/page.tsx` | modify | When interview is on, no CV is stored and the prompt was dismissed, show a small "Get job ready: add your CV" banner linking to Profile CV section / opening the upload. Existing resume upload there is unchanged. |
| `FEATURE_FLAGS.md` | modify | Document `NEXT_PUBLIC_FF_JOB_READY_CV`. |
| `MOCK_INTERVIEW_SETUP.md` | modify | Document CV-on-home flow, stored data (extracted text only), delete behaviour, past-session copy. |
| `types/` | none | `resume-parsers.d.ts` already covers `pdf-parse` and `mammoth`; no change expected. |

## Data Model
Existing `userResumes` (`_id` = userId), extended:
```ts
interface UserResumeDoc {
  _id: ObjectId;
  resumeText: string;        // extracted, clamped to 20,000 chars
  resumeFileName: string;
  updatedAt: Date;
  sizeBytes?: number;        // new
  contentHash?: string;      // new, sha256 of resumeText
  source?: "home" | "interview"; // new
}
```
New `jobReadyState` (`_id` = userId):
```ts
interface JobReadyStateDoc {
  _id: ObjectId;
  cvPromptDismissedAt?: Date;
  uploads: { lastAt?: Date; dayKey?: string; dayCount?: number }; // rate limiting
  generation?: {
    status: "planned" | "running" | "done" | "partial" | "plan_failed";
    resumeHash: string;
    subjectId?: string;
    items: { cvKey: string; title: string; kind: "skill" | "technology" | "project";
             status: "pending" | "done" | "failed" | "skipped"; topicId?: string }[];
    lockedAt?: Date;
    updatedAt: Date;
  };
  dismissedCvKeys?: string[]; // tombstones, max 200
}
```
`topics` documents gain optional `source: "cv"`, `cvKey: string`, `cvDescriptionHash: string` (sha256 of the generated HTML; edited = hash differs from current description). `subjects` gain optional `source: "cv"`. Recommended (not auto-created) indexes: `userResumes` none; `jobReadyState` none (by `_id`), `interviewSessions` `{ userId: 1 }` (likely existing); `topics` unique partial `{ userId: 1, cvKey: 1 }` where `source = "cv"`; `subjects` `{ userId: 1, source: 1 }`. Existing documents are unaffected (all new fields optional).

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `POST /api/job-ready/cv` | yes (401) | multipart `file` (PDF/DOCX, <= 5 MB) | `JobReadyView`; 400 invalid file, 429 rate limited, 503 AI unconfigured (CV still saved) |
| `POST /api/job-ready/cv/generate` | yes (401) | none (server picks next pending items) | `JobReadyView` with updated progress; idempotent, lock-guarded |
| `getJobReadyState()` | yes | none | `JobReadyView`: `{ enabled, aiConfigured, hasCv, fileName?, updatedAt?, dismissed, skippedCount, generation: { status, done, total, failed } \| null, cvSubjectId? }`; never includes CV text |
| `dismissCvPrompt()` | yes | none | `{ success }` |
| `restoreCvPrompt()` | yes | none | `{ success }` |
| `deleteMyCv({ deleteTopics, scrubPastInterviews })` | yes | two booleans (both default false) | `{ success, removedTopics, keptTopics, scrubbedSessions }` |
| `restoreSkippedCvTopics()` | yes | none | `{ success, cleared }` |
| `GET /api/interview/resume` | yes (existing) | none | unchanged |

## UI
`JobReadyCard` (client; dark home styling consistent with `OpenTasksCard`: same card surface, border, radius and spacing tokens; full width above `StatTiles`; stacks on phone). States:
1. **No CV** (`hasCv=false`, not dismissed): heading "Get job ready: upload your CV", one line of value ("We'll turn it into study topics and notes"), a labelled file input / button ("Upload CV (PDF or DOCX, up to 5 MB)"), Dismiss (icon button, `aria-label="Dismiss CV prompt"`).
2. **CV, no topics** (`hasCv`, no generation): "Turn your CV into study topics" with a Create topics button, plus Replace CV and Dismiss.
3. **Working** (uploading / planning / generating): `role="progressbar"` with `aria-valuenow/min/max` and text "Creating topics, 4 of 10"; a visually-hidden `aria-live="polite"` region announces step changes; the card never traps focus or blocks navigation.
4. **Partial / failed**: `role="alert"` message, what finished, **Try again** button (focus moves to it), CV stays saved.
5. **Done**: compact "CV topics ready: N topics in From my CV" with link to the subject on `/topics`, Replace CV. (Phase 2 swaps this for the readiness summary.)
6. **Dismissed or flag/topics off or AI unconfigured**: renders nothing, and does not reserve space.
Errors for file validation show inline under the input (`aria-describedby`). The card shows a skeleton while state loads and renders nothing on state-fetch error (never blocks home). Interactive targets are at least 44 px high on phone; all controls keyboard operable with visible focus rings. Server Components by default; the card, `CvSection` and the hook are client components because of file input and polling.

## Feature Flag / Env
- Flag: `jobReady.cvOnboarding`, env `NEXT_PUBLIC_FF_JOB_READY_CV`, default on (`!== "false"`), in `lib/featureFlags.ts`; documented in `FEATURE_FLAGS.md`. Behaviour: off means no card, Profile section, banner, and the new routes/actions return disabled; existing interview resume upload keeps working. Needs `topics.enabled`. Independent of `interview.enabled`/`progressTracking`.
- Phase 2 flags (not added now): `jobReady.interviewFeedback`, `jobReady.readinessSummary`.
- Env: none new. Optional constants live in `lib/jobReady/config.ts`, not env. Reuses `GEMINI_API_KEY`, `GROQ_API_KEY`, `INTERVIEW_MAX_RESUME_BYTES`.
