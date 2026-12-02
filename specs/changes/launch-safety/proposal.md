# Proposal: launch-safety

## Problem Statement
Before launch (Day 1 of specs/LAUNCH_PLAN.md) any signed-in user can call paid AI endpoints (Gemini, Groq, OpenAI) without a ceiling, so one user or script can run up the bill. The Gemini API key is also sent in the URL query string (`?key=`), which leaks into proxy, platform and error logs. `/api/audio/test` is open to any signed-in user and returns the raw error message on failure. The docs do not say that `NEXT_PUBLIC_FF_INTERVIEW` must be `true` in production, and the new limits need documenting.

## Goals
- Per-user, per-feature, per-UTC-day limits on every paid-AI user action (mock interview, CV analysis, RAG chat, audio transcription/processing), enforced before the paid call.
- Limits stored in MongoDB (atomic upsert with `$inc`, TTL cleanup), defaults in config, overridable by env vars; admins exempt.
- A clear 429 / typed error and a friendly UI message ("You've reached today's limit for X. It resets at 00:00 UTC.").
- Gemini key sent via the `x-goog-api-key` header at every call site; the key never appears in URLs or logs.
- `/api/audio/test` is admin-only and returns only booleans.
- Docs updated (FEATURE_FLAGS.md, QUICK_START.md).

## Non-Goals
- Paid plans, per-plan limits, or an admin UI for limits.
- Global (all-user) spend caps or token-based accounting; limits count requests.
- Rate limiting per minute / burst limiting (the existing CV upload cooldown stays as is).
- Limiting non-AI endpoints or the admin-secret `/api/rag/ingest` route.
- Setting the Vercel env var `NEXT_PUBLIC_FF_INTERVIEW` (done by the orchestrator outside code).
- A new feature flag (this is safety infrastructure, always on).

## Acceptance Criteria
- [ ] Each of the four features (`interview`, `cv`, `rag`, `audio`) has a default daily limit in config; `AI_LIMIT_<FEATURE>_PER_DAY` overrides it, and a missing, non-numeric or non-positive value falls back to the default.
- [ ] A usage counter is stored in MongoDB per user, per feature, per UTC day, incremented with a single atomic upsert (`$inc`), with a TTL index on an expiry field so old counters are removed.
- [ ] The first N calls in a UTC day succeed and call N+1 is refused; the next UTC day starts a fresh counter.
- [ ] Admins (`isCurrentUserAdmin`, which covers `isEnvAdminUser` and `isAdmin: true`) are never limited and do not create counter documents.
- [ ] `POST /api/interview/start`, `submitInterviewAnswer`, `endInterviewEarly`, `generateMyLearningInsights`, `generateMyLearningPlan` and `getMyRevisionTip` check the `interview` limit before calling the LLM.
- [ ] `POST /api/job-ready/cv` and `POST /api/job-ready/cv/generate` check the `cv` limit before any LLM call.
- [ ] `POST /api/rag/chat` checks the `rag` limit before running retrieval or generation.
- [ ] `POST /api/audio/process` (only when it would call OpenAI) and `POST /api/audio/transcribe` check the `audio` limit before doing paid or heavy work.
- [ ] When blocked, routes respond HTTP 429 with JSON `{ error, code: "AI_LIMIT_REACHED", feature, resetsAt }` and a `Retry-After` header; server actions return `{ success: false, error, code: "AI_LIMIT_REACHED" }`. No LLM/OpenAI/Whisper call happens in that case.
- [ ] The `error` text reads "You've reached today's limit for <feature label>. It resets at 00:00 UTC." and the existing UIs (RAG chat widget, home CV upload, mock interview start and answers, learning plan/insights/tips, audio notes AI processing) display it.
- [ ] If the counter store itself fails, the request is refused (fail closed) rather than calling the paid API unmetered.
- [ ] Every Gemini `fetch` (lib/rag/generator.ts, lib/jobReady/llm.ts, lib/interview/generator.ts, lib/interview/insightsGenerator.ts, lib/interview/revisionTipGenerator.ts) sends the key as the `x-goog-api-key` header; no URL contains `key=` or the key value.
- [ ] No log line or thrown error message contains the Gemini key (including when the Gemini response is an error).
- [ ] `GET /api/audio/test` returns 401 when signed out, 403 for a signed-in non-admin, and for an admin a JSON body whose values are all booleans (nested `checks` included); the 500 path does not echo `error.message`.
- [ ] The audio notes page keeps working for non-admins (no crash or false "not ready" banner when the test endpoint returns 403) and still shows the status indicator for admins.
- [ ] FEATURE_FLAGS.md and QUICK_START.md state that `NEXT_PUBLIC_FF_INTERVIEW` must be `true` in production (it is inlined at build time, so redeploy after changing it) and document `AI_LIMIT_INTERVIEW_PER_DAY`, `AI_LIMIT_CV_PER_DAY`, `AI_LIMIT_RAG_PER_DAY`, `AI_LIMIT_AUDIO_PER_DAY` with defaults.
- [ ] Tests for all of the above mock Mongo and every external API (Gemini fetch, Groq/OpenAI SDK, Whisper, Upstash).

## Background
- Auth: routes use `auth()` from `lib/auth.ts`; server actions use `getCurrentUserId()` from `app/actions.ts`. `isCurrentUserAdmin()` (app/actions.ts) uses `isEnvAdminUser` (lib/admin/adminEmails.ts) or `user.isAdmin === true`.
- Paid call sites today: Gemini via raw `fetch` with `?key=` in five files (lib/rag/generator.ts:64, lib/jobReady/llm.ts:23, lib/interview/generator.ts:146, lib/interview/insightsGenerator.ts:150, lib/interview/revisionTipGenerator.ts:43); Groq via the `openai` SDK in the same files; OpenAI in app/api/audio/process/route.ts; local whisper in app/api/audio/transcribe/route.ts.
- User entry points: app/api/interview/start/route.ts, app/interview-actions.ts, app/interview-learning-plan-actions.ts, app/interview-progress-actions.ts, app/api/job-ready/cv/route.ts, app/api/job-ready/cv/generate/route.ts, app/api/rag/chat/route.ts, app/api/audio/*.
- Only existing limit: the CV upload cooldown and daily cap in lib/jobReady/stateStore.ts (`startUpload`), stored on the user's job-ready state doc. No generic limiter exists.
- `/api/audio/test` is fetched by app/audio-notes/page.tsx (`checkApiStatus`), which reads `data.status` and `data.checks.mongodbUri`.
- FEATURE_FLAGS.md documents the interview sub-flags but not the base `NEXT_PUBLIC_FF_INTERVIEW` (default off, `=== "true"` in lib/featureFlags.ts); QUICK_START.md has no flag or limit section.
