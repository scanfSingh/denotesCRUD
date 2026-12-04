# Proposal: reliability-cleanup

## Problem Statement
Day 3 of specs/LAUNCH_PLAN.md. Four reliability problems block a clean launch:
1. `/api/audio/transcribe` shells out to local `whisper-node`, `whisper.cpp` binaries and `ffmpeg-static`. None of this works in Vercel serverless, and it needs a manual model download.
2. Legacy pages unrelated to job prep (`/inventory`, `/families`, `/app-demo`) are still shipped, linked, and indexed in the sitemap, along with their server actions.
3. Hot queries have no indexes. `lib/interview/answerScoreStore.ts` only recommends indexes in a comment. Topics, notes, tasks and CV lookups are unindexed in code.
4. `getAllUsersForAdmin` issues three count queries per user (an N+1), so the admin Users page slows as users grow.

## Goals
- Transcribe audio through OpenAI's hosted API (`gpt-4o-mini-transcribe`, falling back to `whisper-1`) using the existing `openai` SDK and `OPENAI_API_KEY`.
- Keep the Day 1 `audio` daily-limit guard in front of the paid call, and enforce a documented upload size and duration cap that fits Vercel's 4.5 MB request body limit.
- Remove `whisper-node`, `ffmpeg-static`, `fluent-ffmpeg`, `lib/whisper-fix.ts` and related scripts, types and docs, with no stale references left.
- Delete `/inventory`, `/families`, `/app-demo` (pages, layouts, tests, actions, types, nav links, sitemap entry, dead feature flags). `/crud` (Tasks) stays.
- Add idempotent, non-blocking indexes for the hot queries, without duplicating the ones that already exist.
- Make `getAllUsersForAdmin` use a constant number of queries, with an unchanged output shape.

## Non-Goals
- Dropping or migrating the `inventory` and `families` MongoDB collections (data stays in place).
- Deleting `/crud` or the `tasks` collection and its actions.
- Changing the browser-side recording UI (`AudioRecorder` uses the Web Speech API and does not call `/api/audio/transcribe`).
- Chunking or streaming long audio. Over-limit uploads are rejected, not split.
- Adding pagination to the admin Users page.
- Setting the OpenAI spending cap (owner action in LAUNCH_PLAN.md).

## Acceptance Criteria
- [ ] `POST /api/audio/transcribe` returns 401 when signed out and 400 when no `audio` file is sent.
- [ ] The route calls the OpenAI SDK (`audio.transcriptions.create`) with model `gpt-4o-mini-transcribe` and returns `{ transcription }`.
- [ ] If the first model fails with a model-not-found or model-access error (404 / `model_not_found`), the route retries once with `whisper-1`. Other errors are not retried with the fallback.
- [ ] `enforceAiLimit(userId, "audio")` runs before any OpenAI call, and a blocked user gets the 429 limit response with no OpenAI call made.
- [ ] A file over 4 MB (declared `Content-Length` or actual size) is rejected with 413 before the limit guard and before OpenAI is called. An empty file is rejected with 400.
- [ ] An optional `durationSeconds` form field above 300 is rejected with 413 before the OpenAI call. The limits are exported constants, and they are documented in QUICK_START.md.
- [ ] A missing `OPENAI_API_KEY` returns a generic 503 and makes no OpenAI call.
- [ ] Error responses are generic (no provider error text). No log call receives the transcript, the audio bytes or the API key.
- [ ] `whisper-node`, `ffmpeg-static`, `fluent-ffmpeg`, `@types/fluent-ffmpeg`, the `download-whisper` script, `scripts/download-whisper-model.js`, `lib/whisper-fix.ts` and `types/whisper-node.d.ts` are gone, and no source file imports them.
- [ ] `GET /api/audio/test` stays admin-only (401/403) and returns only booleans. `whisperNode` is replaced by `openaiKey`, and `ready` depends on `mongodbUri` and `openaiKey`.
- [ ] `app/inventory`, `app/families` and `app/app-demo` no longer exist. `/crud` still renders.
- [ ] Inventory and family server actions and types (`InventoryItem`, `Family`, `getInventoryItems`, `createFamily`, ...) are removed from `app/actions.ts`, with no remaining references.
- [ ] Navigation (desktop and mobile) has no Inventory or Families link, and `app/sitemap.ts` has no `/app-demo` entry. The orphaned `social.families`, `navigation.inventory` and `navigation.families` flags are removed.
- [ ] The Tasks link, `/crud` sitemap entry, OpenTasksCard, StatTiles and GreetingRow are unchanged.
- [ ] A shared `ensureAppIndexes(db)` creates the indexes listed in design.md. It runs at most once per process, logs a failure without throwing, and does not block the request.
- [ ] No index is created on `ai_usage` or `auth_rate_limits`. Their existing definitions in `lib/aiLimits/store.ts` and `lib/security/authRateLimit.ts` are the single source.
- [ ] `getAllUsersForAdmin` runs exactly 1 users query plus 3 aggregations (topics, notes, tasks) regardless of the number of users, and no `countDocuments` per user.
- [ ] `getAllUsersForAdmin` returns the same fields and values as before, including `tasksCount` counting tasks where the user is `userId` or `createdBy`, and zero counts for users with no data.
- [ ] QUICK_START.md audio section, the project skill (stack, layout, env, pitfalls), SECURITY_NOTES.md (if relevant), SETUP_WHISPER.md / MODEL_DOWNLOAD.md and docs/LLD.md no longer describe local whisper or the legacy pages.
- [ ] specs/LAUNCH_PLAN.md Day 3 status is `done`, with a note that `/crud` was kept on purpose.

## Background
- `app/api/audio/transcribe/route.ts` writes the upload to tmp, converts it with `fluent-ffmpeg` and `ffmpeg-static`, then runs `whisper-node`, with an `exec` fallback to a `whisper.cpp` binary. It already calls `enforceAiLimit(..., "audio")` and `aiLimitResponse`. It echoes `error.message` in a `details` field.
- `app/api/audio/process/route.ts` builds `new OpenAI({ apiKey })` through a local `getOpenAIClient()` that returns null without a key. It also uses the limit guard. The transcribe route reuses this client pattern.
- Nothing in the UI calls `/api/audio/transcribe`. `app/audio-notes/page.tsx` only calls `/api/audio/test` and `/api/audio/process`, and `AudioRecorder` uses the browser Web Speech API. The route is currently an API-only surface.
- `app/api/audio/test/route.ts` hardcodes `whisperNode: true`.
- Existing tests: `app/api/audio/__tests__/limits.test.ts` mocks `whisper-node`, `fluent-ffmpeg`, `ffmpeg-static`, `fs/promises` and `@/lib/whisper-fix`. `app/api/audio/__tests__/test-route.test.ts` asserts the `whisperNode` check.
- `ai_usage` (`lib/aiLimits/store.ts`) and `auth_rate_limits` (`lib/security/authRateLimit.ts`) already create their own indexes. Only `invites` has a dedicated `indexes.ts`.
- `getAllUsersForAdmin` (app/actions.ts) loads every user, then runs three `countDocuments` per user. Tasks count matches `userId` or `createdBy`.
- `/crud` is the Tasks feature and must stay.
