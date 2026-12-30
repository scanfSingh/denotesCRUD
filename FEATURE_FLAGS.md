# Feature Flags

This application uses feature flags to enable/disable functionality. Feature flags can be configured via environment variables.

## Configuration

Add these to your `.env.local` file. Set to `"false"` to disable a feature, or `"true"` (or omit) to enable.

## How flag values are read

Live flag values are stored in MongoDB and read through a plain `findOne` (the document is only written when it is missing, to seed it). Each server instance caches the value in memory for 30 seconds. A change made at /admin/flags is visible immediately on the instance that saved it; other server instances may take up to 30 seconds to reflect it. If the database is unreachable, the last cached value is used, else the env-var defaults.

Two API routes check their flag on the server as well: `/api/interview/start` (`interview.enabled`) and `/api/rag/chat` (`ragChat.enabled`). They use the stored value, so a feature stored as on works even if its env-var default is off. When the flag is off, a signed-in user gets HTTP 404 with a "switched off right now" message, and nothing is saved, counted or sent to the AI. Interviews that are already open can still be answered and finished. If the stored flags cannot be read, these routes use the last value the instance read; if there is none they answer 503, not the env-var default.

## Available Feature Flags

### Audio Notes Features

| Flag | Default | Description |
|------|---------|-------------|
| `NEXT_PUBLIC_FF_AUDIO_NOTES` | `true` | Enable/disable the entire audio notes feature |
| `NEXT_PUBLIC_FF_AI_PROCESSING` | `false` | Enable AI processing of transcriptions (requires OpenAI API key) |
| `NEXT_PUBLIC_FF_LIVE_PREVIEW` | `true` | Show live transcription preview while recording |
| `NEXT_PUBLIC_FF_TOPIC_LINKING` | `true` | Allow linking notes to topics |

### Topics Features

| Flag | Default | Description |
|------|---------|-------------|
| `NEXT_PUBLIC_FF_TOPICS` | `true` | Enable/disable topics feature |
| `NEXT_PUBLIC_FF_TOPIC_SHARING` | `true` | Enable sharing topics with friends |
| `NEXT_PUBLIC_FF_TOPICS_VIEW` | `true` | Read-only mode and the Edit / Read-only toggle on `/topics`. Set to `false` for an Edit-only page: no toggle, `?mode=view` is ignored and `/topics-view` redirects to `/topics` |

The `/topics` UX redesign (single header, subject rail, inline editor, reading pane) added no flag: `NEXT_PUBLIC_FF_TOPICS_VIEW` still only gates Read-only mode and the toggle.

`/topics` is a single page with Edit (default) and Read-only modes; `/topics-view` is only a redirect to `/topics?mode=view`. The old `NEXT_PUBLIC_FF_NAV_TOPICS_VIEW` flag (separate "View" nav link) was removed and setting it has no effect.

### Notes Features

| Flag | Default | Description |
|------|---------|-------------|
| `NEXT_PUBLIC_FF_NOTES` | `true` | Enable/disable notes feature |
| `NEXT_PUBLIC_FF_RICH_TEXT` | `true` | Enable rich text editor for notes |
| `NEXT_PUBLIC_FF_SUMMARIES` | `true` | Enable note summaries |

### Social Features

| Flag | Default | Description |
|------|---------|-------------|
| `NEXT_PUBLIC_FF_FRIENDS` | `true` | Enable friends feature |
| `NEXT_PUBLIC_FF_SHARED_TOPICS` | `true` | Show "Shared with me" in Topics (Read and Edit modes, read-only), plus the home "Shared with you" section and tile. `/shared-topics` always redirects to `/topics?mode=view&shared=1`; the old `NEXT_PUBLIC_FF_NAV_SHARED` flag (Shared nav link) was removed and has no effect |

| `NEXT_PUBLIC_FF_INVITES` | `true` | Invite people who are not on Denotes yet: an invite panel on the Friends screen when a search finds nobody (email invite and a personal invite link), a "Sent invites" list, the `/invite/[token]` landing page, and invite redemption at sign-up, verification and Google sign-in. When off, every invite action returns "Invites are disabled" and the landing page shows the generic invalid message. Needs `INVITE_TOKEN_SECRET`, `NEXTAUTH_SECRET` or `AUTH_SECRET`. See INVITES_SETUP.md |

### Auth Features

| Flag | Default | Description |
|------|---------|-------------|
| `NEXT_PUBLIC_FF_GOOGLE_AUTH` | `true` | Enable Google OAuth login |
| `NEXT_PUBLIC_FF_EMAIL_AUTH` | `true` | Enable email/password login |
| `NEXT_PUBLIC_FF_FORGOT_PASSWORD` | `true` | Enable forgot password feature |

### UI Features

| Flag | Default | Description |
|------|---------|-------------|
| `NEXT_PUBLIC_FF_DARK_MODE` | `true` | Enable dark mode toggle |
| `NEXT_PUBLIC_FF_API_STATUS` | `true` | Show API status indicator |

### Mock Interview (base flag)
- `NEXT_PUBLIC_FF_INTERVIEW` (`interview.enabled`, default **off**; only the exact value `"true"` turns it on): shows the mock interview feature. **Must be `true` in production** or the feature stays hidden. It is a `NEXT_PUBLIC_` variable inlined at build time, so redeploy after changing it. Requires `GEMINI_API_KEY` or `GROQ_API_KEY`. See MOCK_INTERVIEW_SETUP.md. Also checked on the server when an interview starts.

### Notes chat
- `NEXT_PUBLIC_FF_RAG_CHAT` (`ragChat.enabled`, default **off**; only the exact value `"true"` turns it on): shows the notes chat widget. Also checked on the server for every message. See RAG_CHAT_SETUP.md.

### AI usage limits (always on, no flag)
Every paid-AI user action is counted per user, per feature, per UTC day (MongoDB collection `ai_usage`, old counters expire automatically). Admins are exempt from these daily limits (but not from the monthly AI budget below). When the limit is reached the API returns HTTP 429 with code `AI_LIMIT_REACHED` and the UI shows "You've reached today's limit for ... It resets at 00:00 UTC." If the counter store fails, the request is refused. A blocked attempt still counts. These are server-side env vars (not `NEXT_PUBLIC_`); a missing, non-numeric or non-positive value falls back to the default.

| Env var | Default (requests/user/day) | Covers |
|---------|-----------------------------|--------|
| `AI_LIMIT_INTERVIEW_PER_DAY` | `60` | Interview start, each next question, practice retry, learning plan/insights, revision tips. Final scoring is outside this limit for the first 3 attempts per interview; each later attempt counts as one request |
| `AI_LIMIT_CV_PER_DAY` | `20` | CV analysis and topic generation (`/api/job-ready/cv`, `/cv/generate`) |
| `AI_LIMIT_RAG_PER_DAY` | `50` | RAG chat messages |
| `AI_LIMIT_AUDIO_PER_DAY` | `30` | Audio AI processing (OpenAI path) and transcription |

### AI spend caps (always on, no flag)
Each successful paid AI call adds its estimated cost to a per-provider monthly meter (MongoDB collection `ai_spend`, one doc per provider per UTC month, integer micro-USD). Before a paid call the provider's month-to-date spend is compared with its cap. Order of checks: auth, input validation, daily limit, monthly budget, paid call. A request blocked by the budget gives the daily-limit counter back. This is a safety control, so it cannot be switched off by a flag. Admins are not exempt. Gemini over its cap falls back to Groq; when every provider a feature needs is over cap the API returns HTTP 503 with code `AI_BUDGET_REACHED` (with `Retry-After`) and the UI shows "AI features are paused for the rest of the month. Please try again after 1 <next month>." If the spend read fails the call is allowed (logged), except for the final scoring of an interview: it uses only providers whose cap and spend were both read and are under the cap, and otherwise sends no request; metering failures never change the user-facing result. Figures are estimates; the provider dashboards are authoritative.

Cap order: admin override at `/admin/ai-spend`, then env, then built-in default. A cap of `0` (or env `off`) disables the provider. The override is cached in each server instance for 60 s.

| Env var | Default (USD/month) | Covers |
|---------|---------------------|--------|
| `AI_BUDGET_OPENAI_USD` | `5` | Audio AI processing (`gpt-4o-mini`) and transcription |
| `AI_BUDGET_GEMINI_USD` | `20` | Gemini calls (RAG chat, interview, CV, learning plan, revision tips) |
| `AI_BUDGET_GROQ_USD` | `5` | Groq fallback calls for the same features |

Prices live only in `lib/ai/pricing.ts` (checked 2026-12-03, verify against provider pages). Gemini Flash is $0.75 / $3.75 per 1M input/output tokens through 2026-12-31 UTC and $1.50 / $7.50 from 2027-01-01. Optional overrides (USD numbers; an invalid value is ignored; an override replaces the whole date schedule): `AI_PRICE_GEMINI_FLASH_INPUT_PER_M`, `AI_PRICE_GEMINI_FLASH_OUTPUT_PER_M`, `AI_PRICE_GROQ_GPT_OSS_120B_INPUT_PER_M` / `_OUTPUT_PER_M`, `AI_PRICE_GROQ_LLAMA_8B_INPUT_PER_M` / `_OUTPUT_PER_M`, `AI_PRICE_GROQ_LLAMA_70B_INPUT_PER_M` / `_OUTPUT_PER_M`, `AI_PRICE_OPENAI_GPT_4O_MINI_INPUT_PER_M` / `_OUTPUT_PER_M`, `AI_PRICE_OPENAI_TRANSCRIBE_MINI_PER_MIN`, `AI_PRICE_OPENAI_WHISPER_PER_MIN`.

### Mock Interview Video (Level 1)
- `NEXT_PUBLIC_FF_INTERVIEW_VIDEO` (`interview.video`, default **on**; set to `"false"` to turn off): shows a local webcam self-view and speaks each interview question aloud. Requires `interview.enabled`. Also toggleable from the admin flag dashboard. See MOCK_INTERVIEW_SETUP.md.
- `NEXT_PUBLIC_FF_INTERVIEW_PROGRESS` (`interview.progressTracking`, default **on**; set to `"false"` to turn off): stores a score per answered interview question, shows the stored score and tip beside each answer in the user's own report (right after finishing, past interviews and the PDF page; "Not scored" where there is none), and shows a "Progress" tab (score trend, per-topic breakdown, revision suggestions with optional AI tips) on /mock-interview. With it off, reports say nothing about per-answer scores. Requires `interview.enabled`. Also toggleable from the admin flag dashboard. See MOCK_INTERVIEW_SETUP.md.
- `NEXT_PUBLIC_FF_INTERVIEW_LEARNING_PLAN` (`interview.learningPlan`, default **on**; set to `"false"` to turn off): adds a "Learning Plan" tab to /mock-interview with an actionable, tickable study plan built from weak topics (per-answer scores) and interview feedback, and moves the plan card out of the Report tab. Requires `interview.enabled`; weak-topic data also needs `interview.progressTracking`. Also toggleable from the admin flag dashboard. See MOCK_INTERVIEW_SETUP.md.
- `NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS` (`interview.homeProgress`, default **on**; set to `"false"` to turn off): shows an "Interview progress" widget on the home page for signed-in users (latest score, trend, revise-next chips and learning-plan completion) with links into the Progress and Learning Plan tabs. Requires `interview.enabled`; its sections follow `interview.progressTracking` and `interview.learningPlan`. Also toggleable from the admin flag dashboard. See MOCK_INTERVIEW_SETUP.md.
- `NEXT_PUBLIC_FF_INTERVIEW_JOB_READY_VERDICT` (`interview.jobReadyVerdict`, default **on**; set to `"false"` to turn off): shows a "Job ready" / "Not job ready yet" verdict with a bar graph of your last 5 completed interview scores (ready when their average is 8.0 or more; fewer than 5 interviews shows progress instead of a verdict). Practice interviews don't count, and an interview started since this rule was added needs at least 5 answers to count; the setup form and the report say so. Appears first on the Progress tab and on home (inside "How job-ready am I?", or in the Interview progress widget when that card is not shown; the widget then drops its sparkline). Requires `interview.enabled` and `interview.progressTracking`. With it off, home and the Progress tab are unchanged. No new env vars (the threshold and the minimum number of answers are code constants). Also toggleable from the admin flag dashboard. See MOCK_INTERVIEW_SETUP.md.
- `NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE` (`interview.roundsPractice`, default **off**; set to exactly `"true"` to default it on): adds a round picker (Technical, Behavioral, System design, HR), Practice vs Real interview mode (per-answer feedback with retry in Practice) and optional adaptive difficulty to /mock-interview. Only Real interviews count towards the Job ready verdict and report card. Requires `interview.enabled`. The owner turns it on or off at /admin/flags; a value persisted in the database overrides this env default, and if the database is unreachable the server falls back to the env default (off). With it off, the setup screen, API and behaviour are unchanged (technical, real, non-adaptive). No new env vars. Also toggleable from the admin flag dashboard. See MOCK_INTERVIEW_SETUP.md.
- `NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY` (`interview.finishRecovery`, default **on**; set to `"false"` to turn off): unfinished interviews under "Past interviews" in the Report tab get a button: "Get feedback on your N answers", or "Close interview" when there are no answers. Real interviews with time left also get "Continue (M min left)", which opens the interview where it stopped. Requires `interview.enabled`. With it off, those rows show "In progress"; everything else about finishing, saving answers and retrying stays the same. Switching it needs no data change, and reports already made stay available. Also toggleable from the admin flag dashboard; a change applies on the next page load. See MOCK_INTERVIEW_SETUP.md.

### Job Ready (CV onboarding)

- `NEXT_PUBLIC_FF_JOB_READY_CV` (`jobReady.cvOnboarding`, default **on**; set to `"false"` to turn off): shows a "Get job ready: upload your CV" card at the top of the home page for signed-in users, a "Career / CV" section on Profile, and a reminder banner on /mock-interview when the prompt was dismissed and no CV is stored. An uploaded CV (PDF or DOCX, up to 5 MB) becomes a "From my CV" subject with AI-written study topics. Requires `topics.enabled` and `GEMINI_API_KEY` and/or `GROQ_API_KEY` (no new env vars); does not require `interview.enabled`. When off, the card, section and banner are hidden and the `/api/job-ready/*` routes respond 404; the resume upload on /mock-interview keeps working. Also toggleable from the admin flag dashboard. See MOCK_INTERVIEW_SETUP.md.

- `NEXT_PUBLIC_FF_JOB_READY_INTERVIEW` (`jobReady.interviewFeedback`, default **on**; set to `"false"` to turn off): mock interviews start from your saved CV and CV topics, the Progress tab scores each CV skill ("Your CV skills"), and dated interview feedback and tips are added to your CV topic pages (per-user opt-out in Profile > Career / CV). Effective only when `interview.enabled`, `interview.progressTracking`, `jobReady.cvOnboarding` and `topics.enabled` are all on. No new env vars and no extra AI calls. See MOCK_INTERVIEW_SETUP.md.
- `NEXT_PUBLIC_FF_JOB_READY_SUMMARY` (`jobReady.readinessSummary`, default **on**; set to `"false"` to turn off): the home card shows "How job-ready am I?" (CV topics covered, average score, topics below target, topics to revise next) instead of "CV topics ready". Same four dependencies as `jobReady.interviewFeedback`. Also toggleable from the admin flag dashboard.
- `NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD` (`jobReady.reportCard`, default **on**; set to `"false"` to turn off): job-ready users (average of their last 5 completed mock interviews that count >= 8; practice interviews and new interviews with fewer than 5 answers don't count) get a "Share my report card" button on the home card, which publishes an opt-in public snapshot at `/u/<slug>` with a 1200x627 link-preview image. Needs `interview.enabled`, `interview.progressTracking` and `interview.jobReadyVerdict`. The admin value at /admin/flags decides every report card gate; the env defaults apply only if the database cannot be read. With the flag or any of those three off, the button is hidden, the actions refuse and the PDF report page (/reports/report-card) returns 404. `/u/*` depends on the Report Card flag alone: with it off, shared pages and images return 404 (cards are kept, and return when it is turned back on).

### Daily Practice

- `NEXT_PUBLIC_FF_DAILY_PRACTICE` (`dailyPractice.enabled`, default **on**; set to `"false"` to turn off): a "Daily practice" card on the signed-in home with one question per IST day (from your CV topics, else your topics, else a general pool for your role), an AI score out of 10 and current and best streaks. Scoring goes through the `interview` daily AI limit and budget caps. Needs `GEMINI_API_KEY` and/or `GROQ_API_KEY`; does not require `interview.enabled`. Also toggleable from the admin flag dashboard.
- `NEXT_PUBLIC_FF_DAILY_PRACTICE_REMINDERS` (`dailyPractice.reminders`, default **on**; set to `"false"` to turn off): the evening reminder email (cron) and the Profile "Daily practice reminders" toggle. Requires `dailyPractice.enabled`. Env vars: `CRON_SECRET` (required; the cron returns 401 without it) and `DAILY_PRACTICE_REMINDER_CAP` (optional, default 200, clamped to 1..1000, max emails per run). See EMAIL_SETUP.md.
- `NEXT_PUBLIC_FF_DAILY_PRACTICE_VOICE` (`dailyPractice.voice`, default **on**; set to `"false"` to turn off): a Type/Speak toggle on the card; Speak shows the mock-interview `AudioRecorder` and appends the transcript to the answer box (trimmed to 2000 characters). Requires `dailyPractice.enabled` (not `audioNotes.enabled`: no server transcription). Uses the browser Web Speech API (Chrome, Edge, Safari); unsupported browsers see a message and can switch back to Type. No server call, no AI cost.

### Job Match

- `NEXT_PUBLIC_FF_ANNOUNCEMENTS` (`announcements.enabled`, default **on**; set to `"false"` to turn off): the "What's new" panel data, `/admin/announcements`, the feature-email unsubscribe route and the email cron.
- `NEXT_PUBLIC_FF_ANNOUNCEMENTS_EMAIL` (`announcements.email`, default **on**; set to `"false"` to turn off): email opted-in, verified users when an announcement is published with the email box ticked. Requires `announcements.enabled`. Env vars: `CRON_SECRET` (required; the cron returns 401 without it) and `ANNOUNCEMENT_EMAIL_CAP` (optional, default 200, clamped to 1..1000, max emails per run). See EMAIL_SETUP.md.
- `NEXT_PUBLIC_FF_JOB_MATCH` (`jobMatch.enabled`, default **on**; set to `"false"` to turn off): `/job-match` lets a signed-in user paste a job description (200 to 8000 characters) and get the role, level, matched skills, gaps and a short prep plan, one AI call per run through the `cv` daily limit and budget caps. "Add gaps as topics" creates up to 10 topics; "Start a mock interview for this role" (shown only with `interview.enabled`) links to `/mock-interview?role=...&skills=...`, which only prefills the setup form. Only the extracted summary is stored (one doc per user in `jobMatches`); the pasted text is never stored or logged. Needs `GEMINI_API_KEY` and/or `GROQ_API_KEY`. With the flag off the page shows a "turned off" message and the nav and home links disappear.

### Analytics

- `NEXT_PUBLIC_FF_ANALYTICS` (`analytics.enabled`, default **on**; set to `"false"` to turn off): server-side first-time events `signup`, `cv_uploaded`, `report_card_shared` and `daily_practice_answered` in `analyticsEvents` (only `userId`, `name`, `createdAt`; no email, name, IP or free text), plus the admin overview "Growth funnel" (7 and 30 days). First interview started and completed are derived from `interviewSessions` at read time. With the flag off nothing is written and the section shows "Analytics is off".

### Account

- `NEXT_PUBLIC_FF_ACCOUNT_DELETION` (`account.selfDeletion`, default **off**; only the exact value `"true"` turns it on, or switch it on at `/admin/flags`): a "Delete account" section in Profile, where a user types DELETE and confirms with their password, or with an emailed code when the account has no password. The server checks the flag too. Turning it off stops new requests only: a deletion that has started still finishes, and an account being deleted stays closed. Accounts without a password need email to be set up. `CRON_SECRET` is needed for automatic retry and the late sweep. Test it first: QUICK_START.md "Account deletion".

### Privacy

- `NEXT_PUBLIC_FF_PRIVACY_PAGE` (`privacy.page`, default **off**; only the exact value `"true"` turns it on, or switch it on at `/admin/flags`): the public page `/privacy`, the links to it and its sitemap entry. It is published only when the flag is on and all three details are filled in at `/admin/privacy`: who runs denotes, the contact email and how long CVs are kept. Otherwise `/privacy` is not found and nothing links to it. See QUICK_START.md "Privacy page".

### Navigation Features

| Flag | Default | Description |
|------|---------|-------------|
| `NEXT_PUBLIC_FF_NAV_HOME` | `true` | Show Home link in navigation |
| `NEXT_PUBLIC_FF_NAV_TASKS` | `true` | Show Tasks link in navigation |
| `NEXT_PUBLIC_FF_NAV_TOPICS` | `true` | Show Topics link in navigation |
| `NEXT_PUBLIC_FF_NAV_AUDIO_NOTES` | `true` | Show Audio Notes link in navigation |
| `NEXT_PUBLIC_FF_NAV_FRIENDS` | `true` | Show Friends link in navigation |
| `NEXT_PUBLIC_FF_NAV_ANNOUNCEMENTS` | `true` | Show the "What's new" bell in navigation (also needs `announcements.enabled`) |
| `NEXT_PUBLIC_FF_NAV_JOB_MATCH` | `true` | Show Job Match link in navigation (also needs `jobMatch.enabled`) |
| `NEXT_PUBLIC_FF_NAV_PROFILE` | `true` | Show Profile link in navigation |

### Admin flag page

Admins can change flags at `/admin/flags`: each row shows the deployment default ("default On/Off"), a dependency hint where one exists, an "Override" badge when the live value differs from the default, and a Reset button that goes back to the default. The page adds no flag of its own.

## Server-only backend switches

These route work to the Java backend (`backend/`, deployed on AWS via GitHub Actions; see `infra/README.md` and `backend/README.md`). They are plain server env vars, **not** `NEXT_PUBLIC_FF_*` flags and not in the admin flag page: they are infrastructure routing, are never sent to the browser, and give instant rollback on Vercel (change the var, redeploy). Values live in Vercel / `.env.local`; never commit them.

| Env var | Default | Purpose |
|---------|---------|---------|
| `JAVA_API_ENABLED` | off | Master switch. Exactly `true` turns on every registered Java area (`JAVA_AREAS` in `lib/javaApi/config.ts`) that has no value of its own. Anything else leaves areas to their own vars |
| `JAVA_API_TOPICS` | off | `true` sends the five topic server actions to the Java API. `false` is off even with the master on; unset/empty follows `JAVA_API_ENABLED`; any other value is off with a warning |
| `JAVA_API_NOTES` | off | `true` sends the five note server actions (`createNote`, `getNotes`, `getNote`, `updateNote`, `deleteNote`) to the Java API. `false` is off even with the master on; unset/empty follows `JAVA_API_ENABLED`; any other value is off with a warning. Independent of `JAVA_API_TOPICS`; shares the URL, secret and timeout below |
| `JAVA_API_DAILY_PRACTICE` | off | `true` (`false` is off even with the master on; unset/empty follows `JAVA_API_ENABLED`; any other value is off with a warning) sends the data work of Daily practice (`getTodayPractice`: assign/read the day and streak; `submitDailyPractice`: read the day, record the scored answer and update the streak) to the Java API. Independent of the two switches above; shares the URL, secret and timeout below. AI scoring, AI limits/budget and analytics stay in Next; the reminder emails/cron, unsubscribe and reminder preference toggle are not moved |
| `JAVA_API_SUBJECTS` | off | Same per-area rule as above. `true` sends the five subject actions (`createSubject`, `getSubjects`, `getSubject`, `updateSubject`, `deleteSubject`) to the Java API. Independent of every other area |
| `JAVA_API_TASKS` | off | Same per-area rule. `true` sends the five task actions (`createTask`, `getTasks`, `updateTask`, `deleteTask`, `toggleTask`) to the Java API, including the friends-only assignee check; the assignment email is still sent by Next. Independent of every other area |
| `JAVA_API_TOPIC_LINKS` | off | Same per-area rule. `true` sends `linkTopics` and `unlinkTopics` to the Java API. Independent of every other area |
| `JAVA_API_URL` | none | Base URL, `https://...` (or `http://localhost...` for dev) |
| `JAVA_API_SECRET` | none | >= 32 random bytes, shared with the Java service. Never reuse `AUTH_SECRET` |
| `JAVA_API_TIMEOUT_MS` | `5000` | Per-request timeout |

- Enabled only when the switch is `true` and the URL and secret are valid; otherwise the app logs one warning and uses MongoDB as before.
- Reads (`getTopics`, `getTopic`) fall back to MongoDB if Java times out, errors or rejects the token. Writes (create, update, delete) do not fall back once a request was sent, because the outcome is ambiguous; they return the usual generic error.
- Notes follow the same policy: `getNotes` and `getNote` fall back to MongoDB; create, update and delete do not once sent.
- Topic delete removes the whole subtree and its notes in both modes (see QUICK_START.md "Deleting topics"). Deploy the Java build with the cascade before or with this Next change; an older build deletes only the one topic and leaves its subtopics orphaned.
- Deploy order for notes: deploy the Java build that contains `/api/v1/notes` first, then set `JAVA_API_NOTES=true` and redeploy Next. If Next is switched on first, Java answers 404, reads fall back but writes fail with the generic error.
- Daily practice: the first view of the day (`open`) and day reads fall back to MongoDB on any Java failure (`open` is idempotent). The completion write never falls back or retries once sent; it returns the generic scoring error, and a user retry sees the already-completed day (no second AI call, streak not counted twice). In Java mode Next still ensures the unique `{userId, day}` index before its first Java call.
- Deploy order for daily practice: deploy the Java build that contains `/api/v1/daily-practice` first, then set `JAVA_API_DAILY_PRACTICE=true` and redeploy Next. If Next is switched on first, reads and the first view fall back to MongoDB but answers cannot be saved (generic error).
- Subjects, tasks and topic links follow the notes policy: `getSubjects`, `getSubject` and `getTasks` fall back to MongoDB; every write is not retried and does not fall back once sent. Deploy order: deploy the Java build that contains `/api/v1/subjects`, `/api/v1/tasks` and `/api/v1/topic-links` first and check `/actuator/health`, then enable the areas (or set `JAVA_API_ENABLED=true`) and redeploy Next. These three areas are inherited by `JAVA_API_ENABLED=true`, so if the master is already on, deploy Java before merging this change; if Next goes first, reads fall back but writes fail with the generic error. Rollback: set the area to `false` (for example `JAVA_API_TASKS=false`).
- Tasks in Java mode: saves by an assignee who did not create the task need the Java build that lets assignees edit (title, description, deadline, completion). Until it is deployed those saves keep failing with the friends-only message. Either deploy order is safe; with an older Next, a rejected reassignment shows the friends-only message.
- Per-area rule (shared URL/secret still validated): an area var of exactly `true` is on; unset or empty inherits `JAVA_API_ENABLED` (on only if exactly `true`); `false` and any other value (`off`, `0`, `TRUE`, ` true`) is off, and an unrecognised value logs one warning (name only). So `JAVA_API_ENABLED=true` plus `JAVA_API_NOTES=false` is the emergency off for notes alone.
- Rollout: deploy the Java build that serves every registered area first, then set `JAVA_API_ENABLED=true` and redeploy Next. The master turns on all areas at once, so a new area is added to `JAVA_AREAS` only after its Java endpoints are deployed.
- Everything off: unset `JAVA_API_ENABLED` or set it to `false`; areas with their own `=true` stay on until that var is also removed.
- To roll back: with `JAVA_API_ENABLED=true`, set the area var to `false` (unsetting it leaves the area on, since it inherits the master), or unset/`false` the master (areas with their own `=true` stay on). Without the master, unset or `false` the area var. Redeploy. Data is shared, so there is nothing to migrate.

## Example .env.local

```bash
# Disable AI processing (no OpenAI needed)
NEXT_PUBLIC_FF_AI_PROCESSING=false

# Disable topic linking
NEXT_PUBLIC_FF_TOPIC_LINKING=false

# Disable summaries
NEXT_PUBLIC_FF_SUMMARIES=false

# Disable API status indicator
NEXT_PUBLIC_FF_API_STATUS=false
```

## Usage in Code

```typescript
import { featureFlags } from "@/lib/featureFlags";

// Check if a feature is enabled
if (featureFlags.audioNotes.aiProcessing) {
  // AI processing is enabled
}

// Or use the helper function
import { isFeatureEnabled } from "@/lib/featureFlags";

if (isFeatureEnabled("audioNotes", "aiProcessing")) {
  // AI processing is enabled
}
```

## Logging

Server logging is controlled by the server-only `LOG_LEVEL` env var rather than a feature flag. See [LOGGING.md](./LOGGING.md).
