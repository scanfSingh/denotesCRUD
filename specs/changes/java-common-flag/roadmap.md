# Roadmap: moving every backend API to the Java service

Status: proposal for owner review. Written against origin/main at 68a2983 (PR #51 merged). Nothing here is implemented by `java-common-flag`; each slice below becomes its own `/feature` change that follows the pattern in `specs/changes/java-notes-slice` and `java-daily-practice-slice`.

## 1. Inventory

Counted from the source: 114 exported server actions (45 in `app/actions.ts` + 69 in the 17 `app/*-actions.ts` files) and 22 `route.ts` files under `app/api`. 24 actions are already routable to Java (topics 5, notes 5, daily practice 2, subjects 5, tasks 5, topic links 2). Remaining: 84 actions and 20 route files that are candidates, plus the Auth.js and health routes that stay.

`stays` below means it never moves (reason in section 4). Slice numbers refer to section 3.

### 1.1 `app/actions.ts` (45)
| Action | Slice |
| --- | --- |
| getCurrentUserId | stays (session helper) |
| testDatabaseConnection | retire (debug helper, S11) |
| registerUser | S10 (decision D5) |
| resendVerificationEmail | S10 (decision D5) |
| requestPasswordReset | S10 (decision D5) |
| resetPassword | S10 (decision D5) |
| getUserProfile | S2 |
| updateUserProfile | S2 |
| searchUsers | S2 |
| getFriendsForSharing | S2 |
| sendFriendRequest | S2 |
| acceptFriendRequest | S2 |
| rejectFriendRequest | S2 |
| removeFriend | S2 |
| getFriends | S2 |
| getPendingFriendRequests | S2 |
| createTask | done (JAVA_API_TASKS) |
| getTasks | done (JAVA_API_TASKS) |
| updateTask | done (JAVA_API_TASKS) |
| deleteTask | done (JAVA_API_TASKS) |
| toggleTask | done (JAVA_API_TASKS) |
| createTopic | done (JAVA_API_TOPICS) |
| getTopics | done |
| getTopic | done |
| updateTopic | done |
| deleteTopic | done |
| linkTopics | done (JAVA_API_TOPIC_LINKS) |
| unlinkTopics | done (JAVA_API_TOPIC_LINKS) |
| createSubject | done (JAVA_API_SUBJECTS) |
| getSubjects | done (JAVA_API_SUBJECTS) |
| getSubject | done (JAVA_API_SUBJECTS) |
| updateSubject | done (JAVA_API_SUBJECTS) |
| deleteSubject | done (JAVA_API_SUBJECTS) |
| shareTopics | S2 |
| getSharedTopics | S2 |
| getSharedTopicsByMe | S2 |
| createNote | done (JAVA_API_NOTES) |
| getNotes | done |
| getNote | done |
| updateNote | done |
| deleteNote | done |
| isCurrentUserAdmin | S3 |
| getAllUsersForAdmin | S3 |
| getAdminStats | S3 |
| setUserAdmin | S3 |

### 1.2 Other action files (61)
| File | Actions | Slice |
| --- | --- | --- |
| `app/feature-flags-actions.ts` (4) | getFeatureFlagDashboard, setFeatureFlagOverride, clearFeatureFlagOverride, getAllFeatureFlags | S3 |
| `app/ai-spend-actions.ts` (3) | getAiSpendDashboard, setAiBudgetCap, resetAiBudgetCap | S3 |
| `app/announcements-actions.ts` (3) | getWhatsNew, markAnnouncementsRead, setFeatureEmailsPreference | S3 |
| `app/admin-announcements-actions.ts` (5) | getAnnouncementsAdminData, saveAnnouncement, publishAnnouncement, unpublishAnnouncement; sendAnnouncementEmailsNow | S3 (first four), S4 (sendAnnouncementEmailsNow) |
| `app/admin-privacy-actions.ts` (2) | getPrivacyAdminData, savePrivacySettingsAction | S3 |
| `app/daily-practice-actions.ts` (4) | getTodayPractice, submitDailyPractice (done: data via Java; AI scoring finishes in S5); getPracticeReminderPref, setPracticeReminderPref | done / S5 / S4 |
| `app/invite-actions.ts` (7) | createEmailInvite, getMyInviteLink, regenerateInviteLink, listMyInvites, revokeInvite, redeemInviteAction, stashInviteForOAuth | S2 (stashInviteForOAuth stays: sets a cookie) |
| `app/job-match-actions.ts` (3) | analyzeJobDescription, getLatestJobMatch, addJobMatchGapsAsTopics | S5 |
| `app/account-actions.ts` (3) | getMyDeletionInfo, sendMyDeletionCode, deleteMyAccount | stays (session, email and search index are in Next) |
| `app/account-link-actions.ts` (3) | checkConfirmationLink, confirmAccountAction, checkResetLink | stays (sits next to Auth.js, bcrypt and email) |
| `app/report-card-actions.ts` (3) | getMyReportCardState, shareReportCard, stopSharingReportCard | S5 |
| `app/interview-learning-plan-actions.ts` (3) | getMyLearningPlan, generateMyLearningPlan, setLearningPlanItemDone | S5 |
| `app/interview-actions.ts` (10) | submitInterviewAnswer, retryInterviewAnswer, continueInterview, endInterviewEarly, finishPastInterview, closePastInterview, getMyInterviewSessions, getMyInterviewDetail, getLearningInsights, generateMyLearningInsights | S6 |
| `app/interview-progress-actions.ts` (2) | getMyInterviewProgress, getMyRevisionTip | S6 |
| `app/job-ready-actions.ts` (8) | getJobReadyState, dismissCvPrompt, restoreCvPrompt, deleteMyCv, restoreSkippedCvTopics, getReadinessSummary, setInterviewFeedbackAppend, getCvCleanupCounts | S7 |
| `app/rag-actions.ts` (5) | getRagAdminStats, adminIngestRagUrls, adminResetRagKnowledgeBase, getMyRagStats, syncMyNotesToRag | S9 |
| `app/home-actions.ts` (1) | getHomeDashboard | S11 |

Check: 45 + 4 + 3 + 3 + 5 + 4 + 7 + 3 + 3 + 3 + 10 + 2 + 8 + 5 + 1 = 106.

### 1.3 Route files (21)
| Route | Methods | Slice |
| --- | --- | --- |
| `app/api/auth/[...nextauth]/route.ts` | GET, POST | stays (Auth.js) |
| `app/api/auth/verify-email/route.ts` | GET | S10 |
| `app/api/cron/practice-reminders/route.ts` | GET | S4 |
| `app/api/cron/announcement-emails/route.ts` | GET | S4 |
| `app/api/practice/unsubscribe/route.ts` | GET, POST | S10 |
| `app/api/announcements/unsubscribe/route.ts` | GET, POST | S10 |
| `app/api/interview/start/route.ts` | POST | S6 |
| `app/api/interview/resume/route.ts` | GET | S6 |
| `app/api/job-ready/cv/route.ts` | POST | S7 |
| `app/api/job-ready/cv/generate/route.ts` | POST | S7 |
| `app/api/audio/transcribe/route.ts` | POST | S8 |
| `app/api/audio/process/route.ts` | POST | S8 |
| `app/api/audio/test/route.ts` | GET | S8 |
| `app/api/rag/chat/route.ts` | POST | S9 |
| `app/api/rag/chat/reset/route.ts` | POST | S9 |
| `app/api/rag/health/route.ts` | GET | S9 |
| `app/api/rag/ingest/route.ts` | POST | S9 |
| `app/api/export/notes/[id]/route.ts` | GET | S11 |
| `app/api/export/topics/[id]/route.ts` | GET | S11 |
| `app/api/export/notes/route.ts` | GET | S11 |
| `app/api/export/all/route.ts` | GET | S11 |
| `app/api/health/route.ts` | GET | stays (checks this app and its database) |

Direct Mongo reads: `lib/export/data.ts` (used by the export routes) and the `app/reports/*` print views query Mongo directly, with no server action. They must move to Java endpoints before Mongo access is retired. The guard test cannot catch page reads.

## 2. Rules that apply to every slice

1. Same pattern as the done slices: Next keeps session, validation, HTML sanitisation, `revalidatePath`, feature-flag gating and analytics; Java does the data work (and later the AI work) scoped by the token `sub`. Reads fall back to Mongo on `JavaApiNotSent`/unavailable; writes never fall back once sent.
2. Each slice adds exactly one registry entry in `lib/javaApi/config.ts` (the one-line change delivered by this spec), but only in the PR that also ships its Java endpoints, because `JAVA_API_ENABLED=true` turns on every registered area at once.
3. Deploy order per slice: ship the Java build, verify `/actuator/health`, then merge the Next change (inert unless the area is on), then enable. With the master flag already on, merging the registry entry is the enablement; so the per-slice release is "Java first, Next second" and the per-area emergency off (`JAVA_API_<AREA>=false`) is the rollback.
4. Parity evidence: shared JSON vectors generated from the TypeScript side for every pure rule (as `daily-practice.json`), plus a recorded-response comparison for each action's response shape. Quirks are preserved, not fixed, in the migration PR.
5. Java never reads `NEXT_PUBLIC_FF_*` flags (build-time inlined in Next). Feature gating stays in Next; Java endpoints are always on and only reachable with a valid service token. The one exception is cron (S4), which has no Next caller; see D3.
6. Every Java endpoint is scoped by `sub`. Admin-only endpoints need an admin check in Java (see S3), never a client claim.
7. Secrets: no `AUTH_SECRET` on Render. Anything signed today with `AUTH_SECRET` needs a decision (D4).

## 3. Slices (in order)

Order rationale: pure data first (cheap, the pattern is proven), then admin/ops data, then email and cron (needed before AI features can notify), then the shared AI core, then AI features by risk (interviews, CV, audio, RAG), then auth-adjacent routes last because they touch sign-in.

### S1. Core data: subjects, tasks, topic links (done: specs/changes/java-core-data-slice)
- Actions: createSubject, getSubjects, getSubject, updateSubject, deleteSubject; createTask, getTasks, updateTask, deleteTask, toggleTask; linkTopics, unlinkTopics (12 actions). `createTask`/`updateTask` can assign a task to a friend (the assignee must be an accepted friend), so their design must read `friendRequests` (read-only) consistently with S2.
- Routes: none.
- Collections: `subjects`, `tasks`, `topics` (link arrays), read of `sharedTopics`/`friendRequests` only if tasks/links check sharing.
- External services: none.
- Registry areas: `subjects`, `tasks`, `topicLinks` (`JAVA_API_SUBJECTS`, `JAVA_API_TASKS`, `JAVA_API_TOPIC_LINKS`) so each can be switched off alone.
- New Render env vars: none.
- Parity risks: `deleteSubject` cascades (what happens to topics under it) and `deleteTopic` already in Java must stay consistent; task due-date and ordering semantics; task description sanitisation stays in Next (Java has no sanitiser, same rule as topics); link symmetry (both topics updated) must be atomic or at least idempotent; `topics.userId` ObjectId vs string quirks.
- Stays in Next: `revalidatePath`, `sanitizeHtml`, `scheduleUserContentReindex` calls, flag gating.

### S2. Social and sharing: friends, topic sharing, invites, profile
- Actions: getUserProfile, updateUserProfile, searchUsers, getFriendsForSharing, sendFriendRequest, acceptFriendRequest, rejectFriendRequest, removeFriend, getFriends, getPendingFriendRequests, shareTopics, getSharedTopics, getSharedTopicsByMe, createEmailInvite, getMyInviteLink, regenerateInviteLink, listMyInvites, revokeInvite, redeemInviteAction (19 actions).
- Routes: none.
- Collections: `users` (read; profile fields write), `friendRequests`, `sharedTopics`, `topics` (read), `invites`.
- External services: none in Java for this slice. `createEmailInvite` sends an email: Java creates the invite and returns it, Next sends the email through `lib/email.ts` (same split as AI scoring in daily practice) until S4 gives Java a mailer.
- New Render env vars: `INVITE_TOKEN_SECRET` (invite link tokens are generated and redeemed in Java; same value as Next so existing links keep working).
- Parity risks: email masking and public-user shaping (`lib/privacy/publicUser`, `maskEmail`) must be byte-identical; friend-request state machine and duplicate/self-request rules (`lib/friends/requests`); invite redeem atomicity (single-use, expiry, creates friendship); `searchUsers` regex/escape semantics and result limits; profile update touches `users` documents that Auth.js and the Mongo adapter also own (never touch `accounts`, `sessions`, `emailVerified`, credentials fields).
- Stays in Next: `stashInviteForOAuth` (writes a cookie for the OAuth round trip), the invite landing page that reads the token during sign-in (`lib/invites/landing`, called from `lib/auth.ts` callbacks), `revalidatePath`.

### S3. Admin: feature flags, AI spend, announcements, admin users
- Actions: getFeatureFlagDashboard, setFeatureFlagOverride, clearFeatureFlagOverride, getAllFeatureFlags, getAiSpendDashboard, setAiBudgetCap, resetAiBudgetCap, getWhatsNew, markAnnouncementsRead, setFeatureEmailsPreference, getAnnouncementsAdminData, saveAnnouncement, publishAnnouncement, unpublishAnnouncement, isCurrentUserAdmin, getAllUsersForAdmin, getAdminStats, setUserAdmin (18 actions).
- Routes: none.
- Collections: `settings` (flag overrides and budget caps), `ai_spend`, `ai_usage` (read), `announcements`, `announcementEmails` (read), `users`, plus read-only counts across `notes`, `topics`, `interviewSessions`, `analyticsEvents` for `getAdminStats`.
- External services: none.
- Registry areas: `admin`, `announcements` (`JAVA_API_ADMIN`, `JAVA_API_ANNOUNCEMENTS`).
- New Render env vars: `ADMIN_EMAIL` (Java must reproduce `isAdmin`: user flag or env list, email-verified; see `lib/admin/adminEmails.ts`, `lib/admin/users.ts`). Same value as Vercel; keep both in sync.
- Parity risks: this is the security-sensitive slice. The admin check must be evaluated in Java from the database and `ADMIN_EMAIL`, never trusted from Next; `setUserAdmin` last-admin protection and self-demotion rules; flag override resolution (`lib/featureFlagOverrides.ts` has a cache, `getAllFeatureFlags` feeds the whole UI via `FeatureFlagsProvider`, so latency and cache staleness are visible on every page; keep this read cached in Next, see D6); `lib/admin/flagMeta.ts` metadata and dependency hints are TypeScript constants and would be duplicated; budget cap semantics (number or `off`, env default vs override) must match `lib/ai/budget.ts`, which keeps running in Next until S5.
- Stays in Next: flag resolution on the request hot path (`lib/featureFlags.ts` + override cache) reads `settings` directly or via a cached Java call (D6); `NEXT_PUBLIC_FF_*` defaults are build-time and cannot move; `revalidatePath`; the `/admin` pages.

### S4. Cron jobs and email from Java
- Actions: sendAnnouncementEmailsNow, getPracticeReminderPref, setPracticeReminderPref (3 actions).
- Routes: `/api/cron/practice-reminders`, `/api/cron/announcement-emails`. Today scheduled by `vercel.json` crons (`30 13 * * *`, `0 14 * * *`) and authorised with `CRON_SECRET`.
- Collections: `dailyPracticeReminders`, `dailyPractice`, `dailyPracticeStreaks` (read), `users`, `announcements`, `announcementEmails`, `settings` (flag overrides, because both cron routes check `featureFlags.*` which admins can override).
- External services: Resend (email). Java sends through the Resend HTTP API only; the Gmail SMTP fallback in `lib/email.ts` is not ported (D7).
- New Render env vars: `RESEND_API_KEY`, `EMAIL_FROM_RESEND`, `APP_BASE_URL` (links in emails; Next derives it today from `NEXTAUTH_URL`), `CRON_SECRET` (or a distinct `JAVA_CRON_SECRET` if Render cron calls a Java endpoint), `DAILY_PRACTICE_REMINDER_CAP`, `ANNOUNCEMENT_EMAIL_CAP`. New Render resources: two cron jobs (or a Java scheduler, D3). Removing the `crons` block from `vercel.json` is part of the cutover.
- Parity risks: duplicate sends during cutover (Vercel cron and Render cron both live); mitigate by the existing per-user/per-announcement send records (`dailyPracticeReminders`, `announcementEmails`) being the idempotency key in both implementations and by disabling the Vercel cron in the same release that enables Java; eligibility rules (`lib/dailyPractice/eligibility.ts`, IST day, streak at risk, caps, unsubscribed users); flag resolution (reminders and announcement emails are gated by flags with admin overrides, so Java must read `settings` the same way); email template HTML escaping and headers (`List-Unsubscribe`) must match `lib/dailyPractice/reminderEmail.ts` and `lib/announcements/email.ts`; unsubscribe link tokens (D4); cron time zone (Render cron is UTC like Vercel).
- Stays in Next: the unsubscribe landing routes until S10; the `/api/cron/*` routes remain as thin proxies for one soak period so a manual call or rollback to Vercel cron still works.

### S5. AI core and AI scoring/generation
- Delivered in this order inside the slice (each its own change): (a) Java AI core: Gemini client with Groq fallback, spend metering and budget caps, daily limits (`enforceAiUse`); (b) daily-practice scoring; (c) job match; (d) report cards; (e) learning plan.
- Actions: analyzeJobDescription, getLatestJobMatch, addJobMatchGapsAsTopics, getMyReportCardState, shareReportCard, stopSharingReportCard, getMyLearningPlan, generateMyLearningPlan, setLearningPlanItemDone (9 actions); plus the internal `scorePracticeAnswer` call inside submitDailyPractice, which completes the daily-practice area.
- Routes: none new.
- Collections: `ai_usage`, `ai_spend`, `settings` (caps), `jobMatches`, `reportCards`, `interviewSessions` (read), `interviewAnswerScores` (read), `interviewInsights` (read), `jobReadyState`, `topics`/`subjects` (gap topics), `users` (report card share fields), `analyticsEvents` (write).
- External services: Gemini, Groq.
- New Render env vars: `GEMINI_API_KEY`, `GROQ_API_KEY`, `RAG_GEMINI_MODEL`, `RAG_GROQ_MODEL`, `RAG_LLM_TEMPERATURE`, `RAG_REQUEST_TIMEOUT_MS` (the shared LLM config in `lib/rag/config.ts`), `AI_LIMIT_*_PER_DAY`, `AI_BUDGET_{OPENAI,GEMINI,GROQ}_USD`, optional `AI_PRICE_*`.
- Parity risks: highest of all slices. Prompts and JSON-schema parsing are string-for-string ports; the model output validators (`lib/jobMatch/validate`, `lib/reportCard/validate`, `lib/interview/*`) are TypeScript and must be ported with shared vectors; spend and daily-limit counters must be a single source of truth during the soak, because Next-side AI (not yet moved) and Java-side AI both write `ai_usage`/`ai_spend`: use atomic `$inc` upserts with the same keys and the same UTC day boundary, and the same pricing table (`lib/ai/pricing.ts` is the only price source; Java needs a generated copy, vector-tested); Gemini-to-Groq fallback conditions (quota/rate-limit only); budget errors map to the same 429-style responses/messages the UI renders (`AiLimitError`, `AiBudgetError`); LLM nondeterminism means parity is shape-and-rule based, not byte-equal; Render request timeout and Vercel 60 s `maxDuration` interplay (the Next to Java timeout, default 5 s, must be raised per call for AI endpoints, D8).
- Stays in Next: auth, `revalidatePath`, flag gating, `trackEvent` calls (or move with D9), report card public page rendering (`app/u`), `lib/reportCard/urls`.

### S6. Interviews
- Actions: submitInterviewAnswer, retryInterviewAnswer, continueInterview, endInterviewEarly, finishPastInterview, closePastInterview, getMyInterviewSessions, getMyInterviewDetail, getLearningInsights, generateMyLearningInsights, getMyInterviewProgress, getMyRevisionTip (12 actions).
- Routes: `/api/interview/start` (POST, 60 s, resume upload and first question), `/api/interview/resume` (GET).
- Collections: `interviewSessions`, `interviewAnswerScores`, `interviewInsights`, `userResumes`, `jobReadyState`, `analyticsEvents`, `ai_usage`, `ai_spend`.
- External services: Gemini/Groq (question generation, scoring, insights, revision tips). Resume parsing (`lib/interview/resumeParser.ts`, PDF/DOCX) moves to Java here or in S7 whichever lands first (PDFBox/POI); `types/` ambient declarations stay for the Next side until retired.
- New Render env vars: `INTERVIEW_MAX_TURNS`, `INTERVIEW_WEAK_SCORE_THRESHOLD`, `INTERVIEW_MAX_RESUME_BYTES`.
- Parity risks: rounds and practice-mode state machine (`lib/interview/rounds.ts`, `roundsFlag.ts` read a feature flag, see rule 5: Next passes the resolved mode as an explicit request field); progress aggregation (`lib/interview/progress.ts`) and home summary; session view shaping (`sessionView.ts`) hides answers/hints per state; atomic score writes for retries; resume parser output differences (PDF text extraction) change prompts, so compare on a corpus of real CVs; upload size path (see S8 for the transport decision).
- Stays in Next: `kokoroWorker.ts` and all client-side video/voice (browser only); setup prefill (`setupPrefill.ts`, UI state); `revalidatePath`.

### S7. Job-ready and CV
- Actions: getJobReadyState, dismissCvPrompt, restoreCvPrompt, deleteMyCv, restoreSkippedCvTopics, getReadinessSummary, setInterviewFeedbackAppend, getCvCleanupCounts (8 actions).
- Routes: `/api/job-ready/cv` (POST, 60 s, upload + parse + extract topics), `/api/job-ready/cv/generate` (POST, 60 s, LLM study-content generation).
- Collections: `jobReadyState`, `topics`, `subjects` (CV topics, `source:"cv"`, `cvKey`), `userResumes`, `interviewSessions` (read), `analyticsEvents`, `ai_usage`, `ai_spend`.
- External services: Gemini/Groq; resume parsing library.
- New Render env vars: none beyond S5/S6.
- Parity risks: CV topic upsert keys (`cvKey`) and the skip/restore semantics shared with daily practice's CV pool (Java daily practice already reads `source:"cv"` topics: do not change that shape); `lib/jobReady/gates.ts` and `readiness.ts` are pure TypeScript rule sets that need shared vectors; feedback-append writes to `topics` (`feedbackStore`); CV deletion cascade must remove derived topics and RAG vectors (ties to S9).
- Stays in Next: flag gating of the CV prompt UI, `revalidatePath`.

### S8. Audio transcription
- Actions: none.
- Routes: `/api/audio/transcribe` (POST, 60 s), `/api/audio/process` (POST), `/api/audio/test` (GET, admin diagnostic).
- Collections: `ai_usage`, `ai_spend` (OpenAI audio minutes), `notes` is written later by the client through `createNote` (already Java).
- External services: OpenAI (`gpt-4o-mini-transcribe`, `whisper-1` fallback, optional text processing).
- New Render env vars: `OPENAI_API_KEY`, `AI_BUDGET_OPENAI_USD`, `AI_LIMIT_AUDIO_PER_DAY`, `AI_PRICE_OPENAI_WHISPER_PER_MIN`.
- Parity risks: upload size. The 4 MiB cap exists because of the Vercel request body limit (`lib/audio/limits.ts`); if Next proxies the upload to Java the cap stays and the file is streamed through two hops (memory and latency), if the browser calls Java directly the cap can rise but it needs CORS and a browser-usable short-lived token minted by a Next server action (D2). Duration-based pricing must use the same minute rounding. Do not reintroduce local whisper/ffmpeg.
- Stays in Next: `AudioRecorder` and all `MediaRecorder` code (client-only), `revalidatePath`, the admin-only `/api/audio/test` guard can move last or be deleted (D10).

### S9. RAG chat and ingest
- Actions: getRagAdminStats, adminIngestRagUrls, adminResetRagKnowledgeBase, getMyRagStats, syncMyNotesToRag (5 actions).
- Routes: `/api/rag/chat` (POST, 60 s), `/api/rag/chat/reset` (POST), `/api/rag/health` (GET), `/api/rag/ingest` (POST, 120 s, `RAG_INGEST_SECRET`).
- Collections: `rag_chat_sessions`, `notes` and `topics` (read, by `lib/rag/notesLoader.ts`), `ai_usage`, `ai_spend`.
- External services: Upstash Vector (embeddings and search, namespaces: default = public, `user:<id>` = personal), Gemini then Groq; URL fetching for public-content ingest.
- New Render env vars: `UPSTASH_VECTOR_REST_URL`, `UPSTASH_VECTOR_REST_TOKEN`, `RAG_INGEST_SECRET`, `RAG_TOP_K`, `RAG_CHUNK_SIZE`, `RAG_CHUNK_OVERLAP`, `RAG_MAX_HISTORY_TURNS`, `RAG_USER_AGENT`, `AI_LIMIT_RAG_PER_DAY`.
- Parity risks: chunking must be identical or every user's index silently drifts (vector IDs derived from content/offset): port with shared vectors and re-ingest only after a dry-run diff; namespace isolation is a privacy boundary (never mix `user:<id>` with default; test every query path); the `scheduleUserContentReindex` hook is called by the topic/note/CV actions in Next and by Java-mode actions too, so in this slice it becomes either a Java call or a queue entry, and until then notes saved through Java still trigger reindex from Next (already true today); chat today returns one JSON body, not a stream: streaming is a new feature and should be a separate follow-up, not part of parity (D11); history truncation and session ids must match.
- Stays in Next: `RagChatWidget` and `lib/useRagChat.ts` (client), flag gating, `revalidatePath`. `npm run rag:ingest` (CLI) becomes a thin call to the Java ingest endpoint or is retired.

### S10. Email verification, unsubscribe and auth-adjacent actions
- Actions (decision D5, recommended to leave in Next): registerUser, resendVerificationEmail, requestPasswordReset, resetPassword.
- Routes: `/api/auth/verify-email` (GET), `/api/practice/unsubscribe` (GET, POST), `/api/announcements/unsubscribe` (GET, POST).
- Collections: `users` (`emailVerified`, preference flags), `passwordResets`, `auth_rate_limits`.
- External services: Resend (verification and reset emails, from S4's mailer).
- New Render env vars: the unsubscribe token secret (D4); `AUTH_SECRET` must not be copied to Render.
- Parity risks: unsubscribe tokens in emails already sent are HMACs keyed by the Auth secret (`lib/dailyPractice/unsubscribeToken.ts`, `lib/announcements/unsubscribeToken.ts`); either Java verifies with a copy of that key, or links keep pointing to Next and Next proxies after verifying. Verification tokens are consumed by Auth.js flows; `lib/auth.ts` reads `users.emailVerified` directly in the `signIn` callback, which stays; rate limiting (`lib/security/authRateLimit`, `auth_rate_limits`) must be shared by whichever side serves the request; bcrypt cost and timing-safe comparisons.
- Stays in Next: `/api/auth/[...nextauth]` and everything the Auth.js callbacks need (`authorize`, `signIn`, `jwt`, `session`, Mongo adapter); email links keep the Next domain so a proxy route is acceptable for the unsubscribe and verify pages (they are browser GETs that render redirects).

### S11. Home aggregate, cleanup and retirement
- Actions: getHomeDashboard (1); retire testDatabaseConnection.
- Routes: `/api/export/notes/[id]`, `/api/export/topics/[id]`, `/api/export/notes`, `/api/export/all` (all GET); also move the `lib/export/data.ts` reads used by `app/reports/*`.
- Collections: reads from daily practice, interviews, job-ready, topics, announcements (an aggregator over data owned by earlier slices).
- Parity risks: this action composes several already-migrated areas and has a latency budget (`specs/changes/perf-home-load`); one Java aggregate endpoint should replace N calls, not add N more.
- Stays in Next: the server component page, `FeatureFlagsProvider`, and the flag-resolved request fields passed to Java.
- This slice also performs the end-state work in section 5.

## 4. What stays in Next, and why (summary)
| Item | Why |
| --- | --- |
| Auth.js (`lib/auth.ts`, `/api/auth/[...nextauth]`), `getCurrentUserId` | Owner decision: Google sign-in and sessions stay. Java only trusts the 60 s HS256 service token minted from the session |
| `revalidatePath` / `revalidateTag` | Next cache API; cannot run in Java. Every mutating action keeps a thin Next shell that calls Java then revalidates |
| `NEXT_PUBLIC_FF_*` gating and the admin-flag overrides' UI consumption | Build-time inlined into the Next bundle; the browser needs them without a Java hop |
| HTML sanitisation of rich text (`lib/security/sanitizeHtml`) | No Java sanitiser exists; Java stores what Next sends. Revisit only if a client ever calls Java directly (D2) |
| Client-only features: `AudioRecorder`, mock-interview video/voice, `kokoroWorker`, `RagChatWidget`, `useRagChat` | Browser code |
| `stashInviteForOAuth` cookie, redirects, `cookies()` and `headers()` access | Request-scoped Next APIs |
| Page rendering, `app/u` public report cards, `opengraph-image`, `sitemap`, `robots` | Next rendering concerns; they read data via the same actions |
| `ensureAppIndexes` | Keep in Next until Java owns index creation (see section 5) |

## 5. End state

1. Next server actions become thin shells: authenticate, validate/sanitise, call Java (`lib/javaApi/*Client.ts`), map the response, `revalidatePath`, track analytics. The decision between "each action is a shell around a client wrapper" (today's pattern, recommended) and "one generic proxy" is D1; the shell keeps per-action input validation and the generic error messages the UI already renders, so no UI change is needed.
2. Mongo-direct code retirement, per area, after a soak:
   - Soak criteria (suggested): area on in production for 14 days, zero fallback-to-Mongo warnings for the last 7, Java error rate below an agreed threshold, no open parity bugs.
   - Step 1: remove the fallback branch (the `else`/catch path that reads Mongo) but keep the per-area emergency off, now pointing at a "temporarily unavailable" error instead of the old code (D12: whether to keep the old code one more release for the emergency switch).
   - Step 2: delete the Mongo implementation and its tests, delete the area's registry entry and its env var, and make the master flag the only switch.
   - Step 3 (end): remove the master flag, remove `lib/mongodb.ts` from everything except Auth.js's adapter and `lib/auth.ts`, move `ensureAppIndexes` into a Java startup task, and drop the `lib/javaApi/config.ts` registry in favour of unconditional Java calls (keeping URL/secret validation as a startup check).
3. What Mongo access remains in Next at the end: the Auth.js adapter and `lib/auth.ts` callbacks (users, accounts, sessions, `emailVerified`). Everything else goes through Java.
4. Rollback story during soak is the per-area `=false`; after step 1 rollback is a Java redeploy, not a Next flag.
5. Specs stay (never deleted): each slice's `specs/changes/<name>/` is the record.

## 6. Decisions the owner must make
| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | Per-action shells with typed client wrappers (today) vs one generic proxy | Keep shells; they hold validation, sanitising and error mapping (Accepted (owner, 2026-12-15)) |
| D2 | Browser calls Java directly (needs CORS, browser-usable token minted by Next, a Java sanitiser) vs always through Next | Through Next for everything except maybe audio upload (S8) and later RAG streaming; decide at S8 (Accepted (owner, 2026-12-15)) |
| D3 | Cron: Render cron jobs calling a Java endpoint vs a Java `@Scheduled` task | Render cron jobs (no double-run if the web service scales to 2 instances) (Accepted (owner, 2026-12-15)) |
| D4 | Unsubscribe and invite tokens are signed with `AUTH_SECRET` / `INVITE_TOKEN_SECRET`: give Java a dedicated key and accept both for a transition, or keep signing/verifying in Next | Dedicated `UNSUBSCRIBE_SECRET` verified in both for one release; never put `AUTH_SECRET` on Render (Accepted (owner, 2026-12-15)) |
| D5 | Do `registerUser`, `resendVerificationEmail`, `requestPasswordReset`, `resetPassword` move at all | Stay in Next (they sit next to Auth.js, bcrypt and the rate limiter) (Accepted (owner, 2026-12-15)) |
| D6 | Feature-flag overrides: keep Next reading `settings` directly (cached) vs calling Java | Keep direct reads; hot path on every page (Accepted (owner, 2026-12-15)) |
| D7 | Drop the Gmail SMTP fallback in Java (Resend only) | Yes, Resend only; remove SMTP from Next at the end state (Accepted (owner, 2026-12-15)) |
| D8 | Per-call timeout for AI endpoints (default `JAVA_API_TIMEOUT_MS` is 5 s) | Add an optional per-area timeout override; AI areas need up to 55 s (Accepted (owner, 2026-12-15)) |
| D9 | Analytics (`trackEvent`) written by Next vs Java | Java writes it where the event happens, Next keeps UI-only events (Accepted (owner, 2026-12-15)) |
| D10 | Delete `/api/audio/test` instead of porting | Delete (Accepted (owner, 2026-12-15)) |
| D11 | Is RAG streaming in scope (today chat returns one JSON body) | Out of parity scope; separate feature after S9 (Accepted (owner, 2026-12-15)) |
| D12 | Keep the old Mongo path for one release after soak, or delete immediately when fallbacks are removed | Keep for one release, then delete (Accepted (owner, 2026-12-15)) |
| D13 | Render plan: `starter` and one instance is enough for CRUD; AI/RAG/audio slices need more memory/CPU and longer request timeouts | Re-size before S5 (Accepted (owner, 2026-12-15)) |
| D14 | Slice 1 area granularity: one registry entry per slice or one per action group | One per action group (subjects, tasks, topic links) for finer emergency offs (Accepted (owner, 2026-12-15)) |
