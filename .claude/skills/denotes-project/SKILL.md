---
name: denotes-project
description: Project guide for "denotes" (denotesCRUD), a Next.js 15 + MongoDB notes/topics/tasks app with audio transcription, RAG chat and mock interviews. Use when working in this repo: adding pages, server actions, API routes, feature flags, auth, email, RAG or interview features, or debugging setup and env issues.
---

# Denotes project guide

Repo: github.com/scanfSingh/denotesCRUD. Deployed on Vercel at denotes-crud.vercel.app. App name in package.json: `denotes`.

## Stack
- Next.js 15 (App Router), React 19, TypeScript, Tailwind v4 (+ typography plugin)
- MongoDB via the `mongodb` driver (`lib/mongodb.ts` exports a lazy proxy client; use `client.connect()` then `.db()`)
- Auth: next-auth v5 beta (`lib/auth.ts`), Google OAuth + email/password credentials (bcryptjs), MongoDB adapter, email verification and password reset
- Email: Resend via fetch when `RESEND_API_KEY` is set, else nodemailer Gmail SMTP (`lib/email.ts`; see EMAIL_SETUP.md, QUICK_START.md)
- Rich text: Tiptap (`app/components/RichTextEditor.tsx`)
- Audio notes: OpenAI hosted transcription (`gpt-4o-mini-transcribe`, `whisper-1` fallback) + optional OpenAI processing (`lib/audio/*`)
- RAG chat: Upstash Vector (embeddings and search) + Gemini (primary) with Groq fallback
- Mock interview: reuses the Gemini/Groq config from RAG

## Commands
- `npm run dev` / `build` / `start`
- `npm run rag:ingest` (ingest public content into the vector index)
- `npm run topics:orphans` (read-only report of data orphaned by earlier topic deletes)
- `npm run topics:self-links` (read-only report of topics linked to themselves)
- `npm run topics:parent-cycles` (read-only report of self-parented topics and parent loops)
- `npm run topics:duplicate-shares` (read-only report of topic ids stored more than once in a share, and of sharer and recipient pairs with more than one share record)
- `npm run topics:merge-share-records` (owner-run merge of repeated share records; dry run by default, writes only with `-- --apply`)
- `npm run topics:untrimmed` (read-only report of topics whose title or description has leading or trailing whitespace)
- `npm run friends:self` (read-only report of self friend requests and self friendships)
- `npm run cv:kept-topics` (read-only report of CV topics that the earlier description-only rule would delete and the current edit rule keeps)
- `npm run users:duplicate-emails` (read-only report of accounts that share an email address, or whose addresses differ only in letter case; prints ids and counts only)
- `npm run notes:oversize` (read-only report of notes with a field over the size limit or too large to edit)

## Layout
- `app/<route>/page.tsx` + `layout.tsx`: pages (topics (edit + read-only modes; /topics-view redirects), friends, crud (tasks), audio-notes, mock-interview, profile, admin, login, forgot/reset-password). Topics also hosts the read-only "Shared with me" source (`?shared=1`); `/shared-topics` only redirects there
- `app/actions.ts`: main server actions ("use server"): tasks, subjects, topics, notes, friends, sharing, auth helpers. `getCurrentUserId()` is the standard way to get the session user
- `app/interview-actions.ts`, `app/rag-actions.ts`, `app/feature-flags-actions.ts`: feature-specific server actions
- `app/api/*`: route handlers (auth, rag/chat|ingest|health, audio/transcribe|process|test, interview/start|resume)
- `app/components/`: shared UI (Navigation, ProtectedRoute, RagChatWidget, AudioRecorder, ThemeProvider, FeatureFlagsProvider, ...)
- `lib/`: `mongodb.ts`, `auth.ts`, `email.ts`, `featureFlags.ts`, `featureFlagOverrides.ts`, `audio/*` (limits, OpenAI client, transcribe), `ai/*` (pricing, spend metering, budget caps, time limits, shared texts; the only place prices live), `aiLimits/*` (daily per-user limits, `enforceAiUse` = limit then budget), `db/indexes.ts` (hot-path indexes), `rag/*`, `interview/*`, `topics/` (mode, tree, stats, sort, text, navigation, meta, prefs helpers; UI in `app/topics/components/`)
- `lib/account/*`: accounts. Find one with `findByAddress`, add one only with `createAccount`; `confirmation.ts`, `passwordReset.ts` (emailed links, stored as hashes; page actions in `app/account-link-actions.ts`), `googleAccount.ts`, `passwordRules.ts` (client-safe). Password checks go through `lib/security/passwordAttempts.ts`. Account deletion is here too. Every collection with user data must be in `lib/account/dataMap.ts` (a guard test fails otherwise); add new personal fields there too. `lib/privacy/*`: settings of the `/privacy` page, whose text must be updated when the stored data or outside services change
- `lib/javaApi/*`: server-only client for the Java backend (config switch, HS256 service token, fetch client, topics, notes, daily-practice, subjects, tasks and topic-links wrappers); used by the five topic, five note, five subject, five task and two topic-link actions in `app/actions.ts` and by `getTodayPractice` / `submitDailyPractice` in `app/daily-practice-actions.ts` (data only; AI scoring, limits and analytics stay in Next; reminders/cron untouched) when `JAVA_API_TOPICS=true` / `JAVA_API_NOTES=true` / `JAVA_API_DAILY_PRACTICE=true` / `JAVA_API_SUBJECTS=true` / `JAVA_API_TASKS=true` / `JAVA_API_TOPIC_LINKS=true` (six areas), or all registered areas at once with `JAVA_API_ENABLED=true` (an area var `false` is the per-area emergency off). Config lives in the `JAVA_AREAS` registry in `lib/javaApi/config.ts`: a new area is one registry entry, added only after its Java endpoints are deployed
- `backend/`: Spring Boot 3.5 / Java 21 service (topics, notes, daily-practice, subjects, tasks and topic-links APIs, Gradle wrapper, Dockerfile); `infra/`: AWS CDK stack, the deploy target (deployed by `.github/workflows/deploy-java-api.yml`). `backend/` and `infra/` are excluded from the Next.js tsconfig, Jest and Vercel (`.vercelignore`); build/test them with `./gradlew test` in `backend/` and `npm test` in `infra/`
- `types/`: ambient type declarations (resume parsers)
- Setup docs at repo root: QUICK_START, FEATURE_FLAGS, GOOGLE_AUTH_SETUP, EMAIL_SETUP, RAG_CHAT_SETUP, MOCK_INTERVIEW_SETUP. Read the matching doc before changing a feature's setup

## Conventions
1. **Server actions for data access.** Put CRUD in a "use server" file, authenticate with `getCurrentUserId()`, scope every query by user ID, and call `revalidatePath` after mutations. Convert `ObjectId` to strings when returning to the client.
2. **Every new feature gets a feature flag.** Add it to `lib/featureFlags.ts` using `process.env.NEXT_PUBLIC_FF_<NAME> !== "false"` (default on) or `=== "true"` (default off), document it in FEATURE_FLAGS.md, and gate both the route/UI and the navigation link. Check flags via `featureFlags.<group>.<flag>` or `isFeatureEnabled(group, flag)`.
3. **Protect pages** with `ProtectedRoute` or by checking the session; route protection lives with the page's `layout.tsx`.
4. **Content changes re-index RAG.** User notes/topics mutations call `scheduleUserContentReindex` (`lib/rag/ingest.ts`). Keep that call when adding new content mutations. RAG namespaces: default = public, `user:<id>` = personal. Never mix them.
5. **LLM config is centralized.** Gemini/Groq keys and models come from `lib/rag/config.ts`; interview config imports it. Don't add new provider env vars for a feature that can reuse them. Gemini falls back to Groq on any error or timeout. Every AI call takes a `deadlineAt`: start the route or action with `const startedAt = Date.now()`, pass `aiDeadline(startedAt)` (`lib/ai/deadline.ts`), run the request inside `withTimeout`, and declare `maxDuration` in API routes (pages inherit 60 from `app/layout.tsx`). Show users the texts in `lib/ai/messages.ts`, never `error.message`.
6. **Use the `@/` import alias** and keep TypeScript strict (no new `any` unless matching existing patterns).
7. **Emails** go through helpers in `lib/email.ts`; add a new helper there rather than calling nodemailer inline.

## Environment variables (names only; never print or commit values)
`MONGODB_URI`, `NEXTAUTH_SECRET` (or `AUTH_SECRET`; production refuses to run auth without one, see QUICK_START.md), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM_RESEND`, `EMAIL_FROM` (required for Gmail, no default), other SMTP/email vars (see EMAIL_SETUP.md), `OPENAI_API_KEY` (audio transcription and audio AI processing), `GEMINI_API_KEY`, `GROQ_API_KEY`, `UPSTASH_VECTOR_REST_URL`, `UPSTASH_VECTOR_REST_TOKEN`, `RAG_INGEST_SECRET`, `ADMIN_EMAIL` (one address or comma list; no default, unset means no env admins; account must be email-verified; see QUICK_START.md), `NEXT_PUBLIC_FF_*` flags, `JAVA_API_ENABLED` / `JAVA_API_TOPICS` / `JAVA_API_NOTES` / `JAVA_API_DAILY_PRACTICE` / `JAVA_API_SUBJECTS` / `JAVA_API_TASKS` / `JAVA_API_TOPIC_LINKS` / `JAVA_API_URL` / `JAVA_API_SECRET` / `JAVA_API_TIMEOUT_MS` (optional server-only Java backend switch; deliberately not a NEXT_PUBLIC flag; see FEATURE_FLAGS.md), `AI_LIMIT_INTERVIEW_PER_DAY` / `AI_LIMIT_CV_PER_DAY` / `AI_LIMIT_RAG_PER_DAY` / `AI_LIMIT_AUDIO_PER_DAY` (optional daily AI limits; see FEATURE_FLAGS.md), `AI_BUDGET_OPENAI_USD` / `AI_BUDGET_GEMINI_USD` / `AI_BUDGET_GROQ_USD` (monthly USD caps, number or `off`; admin override at /admin/ai-spend; admins not exempt; see FEATURE_FLAGS.md, which also lists the optional `AI_PRICE_*` overrides), optional `RAG_*` and `INTERVIEW_*` tuning vars. Secrets live in `.env.local` (git-ignored). Never read it out loud or include its values in output.

## Common pitfalls
- Audio transcription needs `OPENAI_API_KEY`; uploads are capped at 4 MiB / 300 s (`lib/audio/limits.ts`). Don't reintroduce local whisper or ffmpeg: they don't run on Vercel.
- Missing `MONGODB_URI` throws at first DB use, not at import.
- `lib/mongodb.ts` uses normal TLS verification (no `tlsAllowInvalidCertificates` / `tlsAllowInvalidHostnames`); never add those options.
- `NEXT_PUBLIC_*` flags are inlined at build time, so restart or redeploy after changing them.
- The `inventory` and `families` MongoDB collections still exist but are unused (the pages and actions were removed). Their data was left in place; drop them manually if wanted.
- Hot-path indexes are created best-effort by `ensureAppIndexes` (`lib/db/indexes.ts`); add new ones there, not ad hoc.
- Root `README.md` is the generic Next.js + MongoDB template text; the setup `.md` files are the real docs.

## Workflow for a typical change
1. Find the nearest existing feature (page + actions + flag) and mirror its structure.
2. Implement the server action, then the page/component, then the nav link, all behind a flag.
3. Update FEATURE_FLAGS.md (and the relevant setup doc) when adding flags or env vars.
4. Run `npm run build` to catch type errors before finishing.
