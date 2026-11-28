# Proposal: job-ready-cv-onboarding

> **Phasing.** The full "get job ready" vision is split into two changes.
> **This change is Phase 1 and is specified in full.** Phase 2 is outlined below and will get its own spec (`job-ready-interview-feedback`) after Phase 1 is signed off.
>
> - **Phase 1 (this change):** CV storage hardening, the home "Get job ready" prompt card (dismissable, restorable), AI generation of a "From my CV" subject with topics and study notes (progress UI, retry, idempotent re-upload), replace/delete CV.
> - **Phase 2 (outlined, not specified here):** interview integration (3a-3d below).

## Problem Statement
Denotes should help users get job ready. Today a CV is only requested inside the mock interview setup screen, and it is used for nothing else. A signed-in user who has not uploaded a CV is never asked, and their CV never turns into study material. We want signed-in users to be prompted to upload a CV, have it turned into a set of study topics automatically, and (Phase 2) have mock interviews and feedback tied back to those topics.

## Goals
- Prompt every signed-in user without a stored CV, from the home dashboard, without blocking the app.
- After upload, automatically create a "From my CV" subject with topics (skills, technologies, projects), each with short AI-written study notes, editable and deletable like any topic.
- Make re-upload safe (no duplicate topics, no clobbering of user edits, no resurrecting topics the user deleted) and give users control over their CV (replace, delete).
- Keep CV handling privacy-minimal: store extracted text only, never log CV content.
- Work within Vercel serverless limits by generating step-wise with visible progress, partial results and retry.
- Lay the data groundwork (`source: "cv"` and a stable `cvKey` on topics) so Phase 2 can map interview answers to CV topics.

## Non-Goals (Phase 1)
- Interview changes: questions drawn from CV topics, per-topic scoring tied to CV topics, appending feedback to topic pages, and the readiness summary (all Phase 2).
- Storing the original CV file (only extracted text is kept).
- Legacy `.doc`, scanned/OCR CVs, image uploads.
- Editing the CV text in-app, multiple CVs per user, CV history.
- New LLM provider env vars (Gemini with Groq fallback via existing config only).

## Acceptance Criteria
- [ ] A signed-in user with no stored CV sees a prominent "Get job ready: upload your CV" card at the top of the home dashboard, above the stat tiles.
- [ ] The card does not block the rest of the dashboard or any other page; the rest of the dashboard renders and works while the card is shown or loading.
- [ ] The card has a Dismiss control; after dismissing it, the card is gone on reload and on another device (dismissal is stored per user, server side).
- [ ] A dismissed prompt can be brought back from the Profile page ("Career / CV" section) and from the mock interview setup screen, with no CV required to use either.
- [ ] Uploading a PDF or DOCX of at most 5 MB stores the extracted text for the user; other file types and larger files are rejected with a clear message and nothing is stored.
- [ ] After a successful upload, a subject titled "From my CV" appears containing between 1 and 12 topics (skills, technologies, projects), each with non-empty study notes rendered as valid Tiptap-compatible HTML.
- [ ] The card shows generation progress (for example "Creating topics, 4 of 10") using a progress bar and a polite live status for screen readers, and the user can keep using the app meanwhile.
- [ ] If generation fails or times out partway, topics already created are kept, the card shows what finished and a "Try again" button that resumes only the unfinished topics.
- [ ] If the AI cannot be reached at all, the CV is still saved and the card shows a retry action rather than losing the upload.
- [ ] Once topics exist, the card is replaced by a compact "CV topics ready" summary (count of topics, link to the "From my CV" subject, Replace CV action); it does not show invented readiness numbers.
- [ ] A user who already has a CV stored (for example uploaded via the mock interview) and no CV topics sees a "Turn your CV into study topics" variant instead of an upload prompt.
- [ ] CV-generated topics and the subject are normal user content: they can be edited, deleted and shared, and are re-indexed for RAG (`scheduleUserContentReindex`) after generation.
- [ ] Re-uploading a CV never creates a second topic for a skill already present (matched by `cvKey`), never overwrites a topic the user has edited, and adds only topics for new items.
- [ ] Re-uploading never creates a second "From my CV" subject.
- [ ] Deleting the CV removes the stored text and generation state; the user is asked whether to keep or delete the generated topics, and "delete" removes only CV topics the user has not edited, plus the subject if it becomes empty.
- [ ] The delete-CV dialog offers two independent choices: what to do with generated topics (keep, default; or delete unedited ones), and an unchecked-by-default checkbox "Also remove my CV text from past mock interviews".
- [ ] With that checkbox checked, `resumeText` and `resumeFileName` are cleared on all of that user's `interviewSessions` (and only theirs); scores, answers, feedback, turns and progress remain intact.
- [ ] With it unchecked, past interviews keep their CV copies, and both the dialog and the Profile CV section say so in plain words.
- [ ] Deleting a topic that has `source:"cv"` (from the Topics page or anywhere via `deleteTopic`) records its `cvKey` as a tombstone for that user; re-uploading a CV does not recreate a tombstoned topic.
- [ ] "Delete CV" together with "delete unedited topics" does not add tombstones, so a fresh CV uploaded afterwards regenerates those topics.
- [ ] Profile offers "Restore skipped topics", which clears the user's tombstones so the next generation can recreate them.
- [ ] Rapid repeat uploads are rate limited (a cooldown and a daily cap) with a clear message.
- [ ] No server log line contains CV text, topic notes or file contents; logs carry only user id, counts, lengths, status.
- [ ] Every new action and route requires a session and scopes all queries by the user id; unauthenticated calls return 401 / Unauthorized.
- [ ] With `jobReady.cvOnboarding` off, no card, no Profile section, no mock interview banner and the new routes respond 404/disabled; with `topics.enabled` off the card is not shown.
- [ ] `FEATURE_FLAGS.md` and `MOCK_INTERVIEW_SETUP.md` document the new flag and behaviour.

## Phase 2 outline (separate spec: `job-ready-interview-feedback`)
Behind flags `jobReady.interviewFeedback` and `jobReady.readinessSummary` (both also require `interview.enabled`; (b) and (d) additionally require `interview.progressTracking`).
- **3a. Questions from CV and topics.** `app/api/interview/start/route.ts` already reuses the stored resume; Phase 2 additionally passes the CV topic titles as the default `skills` and the prompt as the preferred label taxonomy, so no re-upload or manual skills entry is needed.
- **3b. Per-CV-skill scores.** The generator is told to prefer CV topic titles as `answerScores[].topic`; `sanitizeAnswerScores` keys through `normalizeTopicKey` (`lib/interview/progress.ts`), and a new `matchCvTopics` (built on `matchUserTopics` rules, exact then whole-word) resolves a score to a CV topic by `cvKey`. The Progress tab shows readiness per CV skill.
- **3c. Feedback on topic pages.** After completion, a dated "Interview feedback" block per topic is appended to the topic description (below a delimited marker so user edits are untouched), deduped per `sessionId`, re-indexed for RAG.
- **3d. "How job-ready am I?" summary.** Replaces the compact "CV topics ready" card state; metrics from real data only: CV topics covered by at least one answered question / total CV topics, average score per CV topic, count of CV topics below the weak threshold, and the next 3 to revise (reuses `buildHomeSummary` and `getWeakThreshold`).
Phase 1 deliberately shapes data (`source`, `cvKey`) so none of this needs a migration.

## Background
Explored current behaviour:
- `lib/interview/resumeStore.ts` already persists one resume per user in `userResumes` (`_id` = userId, `resumeText`, `resumeFileName`, `updatedAt`), upserted by `app/api/interview/start/route.ts` whenever a file is uploaded there. `GET /api/interview/resume` returns only filename and `updatedAt`. No delete exists.
- `lib/interview/resumeParser.ts` parses PDF (`pdf-parse`), DOCX (`mammoth`) and also .txt, clamps to 20,000 chars. `interviewConfig.maxResumeBytes` = 5 MB (`INTERVIEW_MAX_RESUME_BYTES`). Types live in `types/resume-parsers.d.ts`.
- Nothing prompts users on home; `app/components/home/SignedInHome.tsx` renders GreetingRow, StatTiles, ContinueList, OpenTasksCard, SharedWithYou, InterviewProgressWidget using `useHomeData`.
- Topics are stored in `topics` (`title`, Tiptap-HTML `description`, `subjectId`, ...); subjects in `subjects`. `createTopic`/`createSubject` take `FormData`; `getTopics`/`getSubjects` map documents explicitly, so new fields must be added to the mapping to reach the client.
- `lib/interview/progress.ts` has `normalizeTopicKey` and `matchUserTopics` (exact then whole-word title matching) used by the Progress tab.
- LLM calls are duplicated per generator (Gemini via fetch, Groq via the `openai` SDK, config from `interviewConfig`).
- Past `interviewSessions` documents hold a copy of `resumeText` and `resumeFileName` (via `createInterviewSession`), independent of `userResumes`. Phase 1 lets the user choose at delete time whether to scrub these.
- `deleteTopic` in `app/actions.ts` is the single delete path for topics and currently knows nothing about CV topics.
