# Mock Interview Setup Guide

A feature-flagged page (`/mock-interview`) where a logged-in user uploads
their resume, picks a target role/skills/difficulty, and is interviewed by
an AI - one question at a time, with written feedback and a score at the
end.

It reuses the same Gemini-primary/Groq-fallback setup as the AI chat
assistant (see `RAG_CHAT_SETUP.md`) - no separate LLM keys needed.

## Public landing page

With `interview.enabled` on, a signed-out visit to `/mock-interview` returns a
public, indexable landing page instead of redirecting to `/login`
(`app/mock-interview/layout.tsx`); signed-in users get the interview app as
before. Its copy and FAQ live in
`app/components/mockInterview/landingContent.ts`, and each claim follows the
flag of the feature it describes, so update it when a feature changes. With the
flag off the page is noindex and left out of `/sitemap.xml`.

## How it works

```
resume file (PDF/DOCX) ──▶ app/api/interview/start ──▶ lib/interview/resumeParser.ts
                                     │                        (pdf-parse / mammoth)
                                     ▼
                     lib/interview/generator.ts (Gemini, falls back to Groq)
                                     │
                                     ▼
                     interviewSessions (MongoDB) ──▶ first question
                                     │
       user answers ──▶ app/interview-actions.ts ──▶ next question,
                          submitInterviewAnswer()      or final feedback
                                                        after N turns
                                                             │
                                                             ▼
                                          lib/interview/insightsGenerator.ts
                                          (on demand, across ALL completed
                                           sessions) ──▶ interviewInsights
                                                          (MongoDB, cached
                                                           per user)
```

Each interview is a single MongoDB document (`interviewSessions` collection):
resume text, chosen skills/role/difficulty, chosen duration, the full
question/answer transcript, and - once finished - a summary, strengths,
improvements, and a 1-10 score.

### Resume persistence

A user's most recently uploaded resume is saved separately, in its own
`userResumes` collection (one document per user, keyed by `userId`,
`lib/interview/resumeStore.ts`) - so they're not asked to re-upload it on
every visit:

- Uploading a resume when starting an interview always saves it as that
  user's current resume (`saveUserResume`), replacing whatever was saved
  before.
- Starting a new interview without choosing a file reuses the saved resume
  (`getUserResume`) - if none exists yet, the API returns an error asking
  for an upload.
- `GET /api/interview/resume` returns the current filename + last-updated
  time so the setup screen can show "Resume on file" instead of an empty
  upload field; a "Replace" button reveals the file input again so the
  user can swap it out anytime.

### Duration (30 / 60 / 90 minutes)

The candidate picks a duration on the setup screen. `durationMinutes` is
stored on the session document at creation time, and the interview ends
automatically - triggering final feedback - whichever comes first:

- **Time runs out**: `isInterviewTimeUp()` (`lib/interview/store.ts`) compares
  `createdAt + durationMinutes` against the current time. It's checked
  server-side on every answer submission (`submitInterviewAnswer` in
  `app/interview-actions.ts`), so it's enforced even if the client's own
  countdown is tampered with or closed.
- **The turn-count ceiling** (`INTERVIEW_MAX_TURNS`, default 40) is hit - a
  defensive backstop only, high enough that a normal 30/60/90-minute
  interview never reaches it.

The client mirrors the same deadline for a live countdown in the interview
header (turns red in the last minute) and auto-ends the interview the moment
it hits zero, via the same "end early" flow the candidate's own "End
interview" button uses.

### Cumulative learning plan

Beyond a single interview's feedback, the candidate can see a "what to study
next" plan built from *every* completed interview at once - so a weakness
that keeps showing up across several interviews stands out instead of being
buried in one session's notes.

- `lib/interview/insightsGenerator.ts` collects every completed session's
  role/skills/difficulty/score/strengths/improvements
  (`getCompletedInterviewFeedbacks()` in `lib/interview/store.ts`) and asks
  the same Gemini-primary/Groq-fallback setup to find recurring themes,
  returning a short overall summary plus a prioritized list of topics
  (`{ topic, reason, priority }`), each grounded in what the feedback
  actually said.
- The result is cached per user in its own `interviewInsights` collection
  (`lib/interview/insightsStore.ts`, one document per user) rather than
  recomputed on every page load - it only changes when the candidate asks
  for it.
- `getLearningInsights()` (a server action) reads the cached plan;
  `generateMyLearningInsights()` recomputes it from the latest feedback and
  saves it. Both are called from `app/mock-interview/MockInterviewApp.tsx`, with a
  "Generate"/"Refresh" control under Past Interviews, and an "Update my
  learning plan" shortcut right after a fresh interview's own feedback.
- Needs at least one completed interview - `generateMyLearningInsights()`
  returns a friendly error otherwise rather than calling the LLM.

### Interview and Report tabs
- The page has two tabs. **Interview** holds the setup form and the live
  interview. **Report** holds the feedback and past interviews (and their
  transcripts). With `interview.learningPlan` off, it also holds the learning
  plan card; with it on, the plan lives in the **Learning Plan** tab.
- Finishing an interview (final answer, "End interview" or the timer)
  switches to the Report tab automatically; "Start another interview"
  returns to the Interview tab.
- Both panels stay mounted, so you can check the Report tab mid-interview
  without losing your typed answer or the countdown.

### Progress tracking (`interview.progressTracking`, on by default)

When an interview finishes (natural end, time up, or ended early with at least
one answer), the final evaluation also scores every answered question (1-10)
and tags it with a short topic label. These are stored per user in the
`interviewAnswerScores` collection (user ID, session ID, turn index, question,
answer, topic, score). Interviews completed before this feature have no
per-answer data, so they appear in the score trend only.

The user's own report shows them beside the answers, right after finishing, for
a past interview and on the print/PDF page: "Score: 7/10", the tip where one is
stored, or "Not scored" when that answer has no stored score (for example in
older interviews). Practice keeps its "Best: 7 / 10" line in the transcript. A
score is shown only when the stored question and answer match the ones in the
report. If the scores can't be read, the report still opens and says so. Showing
them makes no AI call. The public report card never shows per-answer scores.
With the flag off, reports say nothing about per-answer scores.

The **Progress** tab on /mock-interview shows:

- **Score trend** - overall score of each completed session, oldest to newest.
  Sessions with a score of 0 (ended early without an evaluation) are excluded.
- **By topic** - average score and answer count per topic, weakest first.
- **Revise next** - topics whose average is below the weak threshold and that
  have at least one weak answer (max 8). A topic whose label matches the title
  of one of your own topics links to your topics page. "Get a tip" asks Gemini
  (Groq fallback) for a short revision tip based on your weak answers; tips are
  generated on demand and not saved.

Optional env var:

```bash
INTERVIEW_WEAK_SCORE_THRESHOLD=6   # topics averaging below this are "weak" (default 6)
```

Set `NEXT_PUBLIC_FF_INTERVIEW_PROGRESS=false` to turn the feature off: no
per-answer scores are stored and the tab is hidden. Suggested (optional) indexes
on `interviewAnswerScores`: `{ userId: 1, createdAt: -1 }`,
`{ userId: 1, topicKey: 1 }`, and unique `{ sessionId: 1, turnIndex: 1 }`.

### Learning Plan (`interview.learningPlan`, on by default)

The **Learning Plan** tab (after Progress) shows one cumulative plan per user,
stored in the `interviewInsights` collection. It is built from two sources:
weak topics from per-answer scores (topics below `INTERVIEW_WEAK_SCORE_THRESHOLD`,
with their lowest-scoring answers; these are ranked high priority and show
their average score and answer count) and the strengths/improvements text of
your completed interviews. Each item has a reason, a priority and 2-4 concrete
study steps, and links to your own topic when the title matches.

- Tick "Mark done" on an item to track it; done state is saved and kept when
  you regenerate, for items whose topic still appears.
- The plan is never regenerated automatically. When you have completed more
  interviews than the plan was based on, a notice offers "Regenerate plan".
- Plans saved before this feature still render (without steps).
- It uses the same Gemini-then-Groq config as the rest of the interview
  feature; there are no new LLM env vars. If progress tracking is off, the plan
  uses feedback only.

Set `NEXT_PUBLIC_FF_INTERVIEW_LEARNING_PLAN=false` to hide the tab and keep the
plan card on the Report tab.

### Home page progress widget (`interview.homeProgress`, on by default)

Signed-in users see an **Interview progress** card on the home page: sessions
completed, latest and average score, a score trend, the weakest topics, up to
three "Revise next" suggestions and learning-plan completion ("x of y done").
It reuses the Progress and Learning Plan data, so the topic/trend sections need
`interview.progressTracking` and the plan section needs `interview.learningPlan`.
It links to `/mock-interview?tab=progress` and `/mock-interview?tab=learningPlan`;
those `tab` query values open the matching tab on load (unknown values, or a tab
whose flag is off, open the Interview tab).

Set `NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS=false` to hide the widget.

### Job ready verdict (`interview.jobReadyVerdict`, on by default)

A "Job ready check" shows whether you are job ready: the **average of your last
5 completed interviews is 8.0 or more** (out of 10). Completed means the same as
the score trend: a completed session with feedback and a score of 1-10 (early-end
fallback sessions, sessions without answers and sessions stored with
`excludedFromVerdict` are ignored). With fewer than 5
the card shows "Complete 5 interviews that count to get your verdict (X of 5
done)". The
comparison uses the unrounded average; the displayed average is floored to one
decimal so a not-ready average never reads 8.0. It appears first on the Progress
tab and on home. The threshold (8) and window (5) are the constants
`JOB_READY_THRESHOLD` and `JOB_READY_WINDOW` in `lib/interview/jobReadyVerdict.ts`;
there is no env var for them. Needs `interview.progressTracking`. Set
`NEXT_PUBLIC_FF_INTERVIEW_JOB_READY_VERDICT=false` to turn it off.

A real interview counts only with at least 5 answers. The number is the constant
`MIN_ANSWERS_FOR_VERDICT` in the same file. It is copied onto each session when
it starts (`minAnswersForVerdict`), whatever the flags, so changing it affects
only interviews started afterwards. Sessions without the field were started
before the rule and count as before. Practice interviews never count. The setup
form states the rule above the start button, and the report of an interview with
too few answers says why it does not count.

### CV on the home page (`jobReady.cvOnboarding`, on by default)

Signed-in users without a stored CV see a "Get job ready: upload your CV" card on the home page (it can be dismissed, and brought back from Profile > Career / CV or from the banner on this page). The CV is the same one this screen reuses (`userResumes`), so a CV uploaded here also powers the home card ("Turn your CV into study topics").

- **What is stored:** extracted text (max 20,000 characters), the file name, size and a hash. The original file is never stored. PDF and DOCX only, up to `INTERVIEW_MAX_RESUME_BYTES` (5 MB). Uploads are rate limited (30 second cooldown, 10 per day).
- **Topics:** one "From my CV" subject with up to 12 topics, each with short study notes, generated in steps of 3 with visible progress. A failure keeps finished topics and offers "Try again". Re-uploading only adds topics for new items; it never overwrites an edited topic or creates a second subject.
- **Deleting topics:** deleting a CV-generated topic remembers it, so a re-upload does not recreate it. Profile has "Restore skipped topics" to clear that list.
- **Deleting the CV:** Profile > Career / CV > Delete CV removes the stored text and generation state, clears the skipped-topics list, and lets you keep all generated topics (default) or delete only the ones you have not edited.
- **Past interviews keep a copy:** each past mock interview stores its own copy of the CV text. By default deleting your CV leaves those copies. The delete dialog has an unchecked "Also remove my CV text from past mock interviews" option that clears the CV text and file name from all of your past interviews; scores, answers and feedback stay. An interview in progress continues without CV context.
- **Privacy:** logs only record user ids, counts and status codes, never CV text or notes. No new env vars: it reuses `GEMINI_API_KEY` and `GROQ_API_KEY`.

### Interviews from your CV and interview feedback (`jobReady.interviewFeedback` and `jobReady.readinessSummary`, on by default)

Both flags need `interview.enabled`, `interview.progressTracking`, `jobReady.cvOnboarding` and `topics.enabled`. No new env vars; the final evaluation call you already make is extended, so there are no extra AI calls.

- **CV-seeded interviews:** the setup screen says which CV is used ("Using your saved CV" with the number of CV topics, or "Using uploaded file" when you choose a file for one interview). With no file and no skills typed, the session's skills are your CV topic titles (max 12). Typed skills are used as typed. The CV topic titles (titles only) are stored on the session and passed to the interviewer as preferred topic labels.
- **Per-CV-topic scores:** the final evaluation is asked to use the CV topic titles verbatim as each answer's topic. Answers are mapped to a CV topic at read time (exact normalised match, else a whole-phrase match against CV topics only), so the Progress tab shows "Your CV skills" (average, answer count, "Needs work", "On track" or "Not practised yet") and "Other topics" for the rest. Same 200-answer window and weak threshold as before.
- **Stored fields:** `interviewSessions.cvTopicTitles` (titles only); `interviewAnswerScores.feedback` and `tip` (plain text, at most 200 characters each, only for the lowest-scoring answers); `jobReadyState.interviewFeedbackAppend` (absent means on).
- **Feedback on topic pages:** after an interview completes, each CV topic that received answers gets an "Interview feedback" section at the end of its description with one block per session (heading "Mock interview, <date> (ref <12 hex>)", the average score, and up to 3 answers' feedback and tips). Re-running for the same session replaces that block; at most the last 5 blocks are kept. The section uses only headings, paragraphs, lists and a rule, recognised by its heading text, so it survives the topic editor. Only this section is written, with a check that the topic did not change meanwhile; your own text is never modified. Non-CV topics are never touched. Turn it off in Profile > Career / CV ("Add interview feedback to my CV topics").
- **Unedited topics:** an appended feedback section does not count as an edit, but anything you type in or after it does. "Delete topics I haven't edited" still removes a CV topic that is otherwise as generated (the feedback is removed with it; the interview history stays on the Progress tab). A CV topic is kept if you changed its title, its own description or its subject, moved it under another topic, or linked it. Notes, subtopics and sharing do not count. Topics generated before title hashes were stored are also kept if they were saved at any time after creation, including by interview feedback; delete those by hand if unwanted. `npm run cv:kept-topics` (read-only, `-- --user <id>` for one user) lists the topics the earlier description-only rule would have deleted and this rule keeps. Subtopics under a removed topic, at any depth, are deleted with their notes. A CV topic you edited is kept with everything under it, and becomes a top-level topic if its parent is removed. Notes directly on removed CV topics are kept as unattached notes, and removed topics are dropped from links and shares.
- **Home summary:** with `jobReady.readinessSummary` the home card shows "How job-ready am I?": CV topics covered, the average of per-topic averages, topics below the weak threshold and up to 3 topics to revise next, all computed from your stored answers. The interview progress widget then hides its own "Revise next" chips.
- **Privacy:** logs only carry ids and counts, never CV text, answers, feedback or topic titles.

## Step 1: Install the new dependencies

This feature adds two packages for parsing uploaded resumes - run this
locally (this environment couldn't reach the npm registry to do it for you):

```bash
npm install pdf-parse mammoth
```

## Step 2: Turn the feature on

No new API keys needed if Gemini/Groq are already configured for the chat
assistant. Just set:

```bash
NEXT_PUBLIC_FF_INTERVIEW=true
```

Optional tuning (defaults shown):

```bash
INTERVIEW_MAX_TURNS=40         # question/answer pairs before feedback
INTERVIEW_MAX_RESUME_BYTES=5242880   # 5MB upload limit
```

Keep `INTERVIEW_MAX_TURNS` at 5 or more: with a lower value no new interview can
reach the number of answers needed to count towards "Job ready".

Like every other flag in this app, `interview.enabled` is also toggleable
at runtime from the admin dashboard's Feature Flags panel - no redeploy
needed to turn it on/off later.

## Step 3: Try it out

Once the flag is on, "Mock Interview" appears in the nav and as a home-screen
quick action. The first time, upload a resume (PDF or DOCX only - legacy
`.doc` and scanned image PDFs aren't supported); after that it's remembered,
so later visits just show "Resume on file" with a "Replace" option instead
of asking again. Enter a target role, optionally list skills to focus on, pick
a difficulty and a duration (30/60/90 minutes), and start.

A target role is required, on the page and on the server: without one,
`/api/interview/start` replies 400 `ROLE_REQUIRED` before it saves a CV, counts
towards the daily limit or calls the AI. The field is filled in for you from the
link (`?role=`), or else from your most recent interview with a role you entered,
and you can change it. "Software Engineer" is not suggested from earlier
interviews, because it used to be stored when no role was entered. Existing
interviews keep their stored role.

The role can be up to 100 characters and the skills entry up to 600, counted
after trimming. The page shows the limit under the field; the server replies 400
`ROLE_TOO_LONG` or `SKILLS_TOO_LONG` before it reads or saves a CV, counts
towards the daily limit or calls the AI. CV topic titles used as skills are not
checked. Existing interviews with a longer role or skills work as before; a
longer role is not suggested again.

Each question can be answered either by typing or - via the "Speak" toggle
above the answer box - by voice: it reuses the same `AudioRecorder` component
and browser Speech Recognition API as the audio notes feature, so there's no
separate backend transcription call. The transcript lands in the same
editable textarea rather than auto-submitting, so a misheard word can be
fixed before sending. Voice mode needs a Speech-Recognition-capable browser
(Chrome, Edge, or Safari) and microphone permission - unsupported browsers
fall back to a message and the candidate can just type instead.

## Finishing an interview

Every ending (last answer, time up, "End interview", the Report tab button)
goes through `finishInterview` in `lib/interview/finish.ts`.

- **Answers first**: an answer is saved before any limit check or AI call, and
  only to the question it was written for. Sending the same text again is safe.
- **One report**: scoring is claimed on the session document
  (`scoringClaim`), so two tabs give one AI call and one report. A claim
  expires after 2 minutes. A stored report is never overwritten.
- **Attempts**: each interview has 3 final-scoring attempts outside the daily
  limit (`scoringAttempts`). An attempt is used when a request is sent, also
  when the AI service fails. Later attempts each count as one request in
  `AI_LIMIT_INTERVIEW_PER_DAY`. The monthly spend cap applies to all of them.
- **Time**: one attempt, main service and backup together, stops after 45
  seconds. `app/mock-interview/layout.tsx` sets `maxDuration = 60` for the
  page and its server actions. The first question, the learning plan and
  revision tips have the same limit, and also end 52 seconds after their
  request started (`lib/ai/deadline.ts`). With a Groq key set, Gemini gets at
  most 30 seconds, then Groq answers.
- **Failure**: the interview stays unfinished with all answers, and nothing is
  stored as score or feedback. There is no default score.
- **Recovery** (`interview.finishRecovery`, on by default): unfinished
  interviews among the 20 most recent can be finished, or closed when they have
  no answers, from "Past interviews" in the Report tab.
- **Continuing** (same flag): a real interview with time left can be opened
  again with "Continue (M min left)". `continueInterview` returns the saved
  questions and answers and the time left by the server's clock, which never
  pauses. It makes no AI call and uses no daily limit. Practice interviews
  can't be continued.
- **One next question**: fetching a question is claimed on the session document
  (`questionClaim`) before the daily limit is counted, so double clicks, tabs
  and devices give one AI call and one question. A failed or refused fetch
  frees the claim at once; one that ends without reporting back expires after
  2 minutes. The claim never blocks finishing the interview.
- **Older interviews**: new sessions carry `schemaVersion`. An interview without
  it that is finished with the Report tab button is stored with
  `excludedFromVerdict: true` and is left out of the Job ready verdict and the
  report card, like a practice interview. No migration is needed.
- **Too few answers**: a real interview that ends with fewer answers than its
  stored `minAnswersForVerdict` is stored with the same marker, however it was
  finished. It still gets its full report and appears in the Progress tab.

The limits are constants in `lib/interview/finishConfig.ts`; the texts are in
`lib/interview/messages.ts`.

## Interview behaviour notes

- **Ending an interview** asks for confirmation first. When the timer runs
  out the interview ends automatically (no confirmation) and a "Time's up"
  notice is shown.
- **Zero answers**: ending with no answered questions skips the LLM, stores
  no score or feedback (`endedWithoutAnswers: true`), and the session is
  never included in the learning plan. Past rows show "Ended - no answers".
- **Failed submits** keep the typed answer in the textarea. Cmd/Ctrl+Enter
  submits an answer.
- **Past interviews**: completed sessions with feedback open a detail view
  (score, feedback, full transcript) via the `getMyInterviewDetail` action,
  which only returns sessions owned by the signed-in user. With
  `interview.progressTracking` on, each answer has its stored score and tip, and
  the report shown right after finishing ends with the same transcript.

## Video interview (`interview.video`, on by default)

Level 1 "video interview" is enabled by default. Set
`NEXT_PUBLIC_FF_INTERVIEW_VIDEO=false` (or flip `interview.video` in the admin
flag dashboard) to turn it off. The env var is only the factory default used
when the settings document is first created; once it exists, the dashboard
value wins.

- **Self-view camera**: a local preview using `getUserMedia({ video: true })`
  once the interview starts. If permission is denied or there is no camera,
  a notice is shown and the interview continues text-only. The camera can be
  toggled off, and is stopped when the interview ends or the page is left.
- **Spoken questions**: each question is read aloud. The first use downloads
  the Kokoro voice model (`onnx-community/Kokoro-82M-v1.0-ONNX`, roughly 90 MB)
  from the Hugging Face CDN, then the browser caches it. While it loads, and
  if it fails or is unsupported, the browser's built-in `speechSynthesis`
  voice is used. "Mute interviewer" and "Replay question" controls are
  provided.
- **Privacy**: nothing is recorded, stored or uploaded. Video stays in the
  browser; the only network traffic added is the model download.
- **Speak answers**: the microphone recorder is disabled while the
  interviewer is speaking so its voice is not transcribed. Headphones are
  recommended to avoid echo.
- `NEXT_PUBLIC_*` flags are inlined at build time; restart/rebuild after
  changing the env var.

## Rounds and practice mode (`interview.roundsPractice`)

- **Off by default.** Enable it at /admin/flags (or set
  `NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE=true` and rebuild). The start
  route and server actions use the same admin-set value as the page. A
  value already stored in the database wins over the env default, so check
  /admin/flags after deploying.

- **Round**: Technical, Behavioral, System design or HR. The round sets the
  question style and the scoring rubric (technical: correctness/depth/clarity;
  behavioral: STAR; system design: requirements/trade-offs/scale; HR:
  clarity/confidence).
- **Practice mode** (default): after each answer you see a score, what you
  got right, what was missing and what a strong answer covers, and can
  retry the question. The feedback and the next question come from ONE AI
  call per answer; "Retry this question" costs one extra feedback-only call.
  The next question is generated from your first attempt, so a better retry
  does not regenerate it. Your best attempt's score is the one stored.
- **Real interview**: no per-answer feedback, exactly as before.
- **Adaptive difficulty**: after each answer the level goes up when the score
  is 8 or more, down at 5 or less, else stays; "Starting level" is the first
  level. In Practice mode the score is the one you see. In Real mode the same
  AI call returns a hidden 1-10 score for your answer that only steers the
  next level: it is never shown, never stored as an answer score and does not
  feed the Job ready verdict. With adaptive off, no score is requested.
- **Job ready**: practice sessions are stored and labelled in history but never
  count towards the Job ready verdict, report card sessions, skills or
  question count. Practice answer scores do feed per-topic stats and the
  learning plan.
- Sessions saved before this feature read as Technical / Real / not adaptive.

## Notes on deploying to Vercel

- `app/api/interview/start/route.ts` runs on the **Node.js runtime**
  (`export const runtime = "nodejs"`) since resume parsing and the MongoDB
  driver need Node APIs - it won't work on the Edge runtime.
- `pdf-parse` and `mammoth` are both pure JS/WASM, so no native build step
  or extra Vercel configuration is required beyond `serverExternalPackages`
  in `next.config.js` (already added).
- Resumes are stored as extracted plain text on the session document, not
  as the original file - nothing binary is kept in MongoDB.

## Extending this

- **Role-specific question banks**: right now every question is generated
  fresh by the LLM; a curated question bank per role could be blended in
  for more consistency across interviews.
- **Resume reuse**: since resume text is already saved per session, a
  "reuse my last resume" shortcut on the setup screen would save a
  re-upload for repeat practice.
