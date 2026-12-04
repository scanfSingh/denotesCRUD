# Design: reliability-cleanup

## Approach
**Transcription.** Rewrite `app/api/audio/transcribe/route.ts` as a thin handler: auth, size and duration checks, the existing `enforceAiLimit(userId, "audio")`, then `openai.audio.transcriptions.create({ file, model })`. The `file` is built with `toFile(buffer, name, { type })` from the `openai` SDK (v4.104 installed). All local file, ffmpeg, whisper and `child_process` code is deleted. OpenAI accepts webm, ogg, mp3, mp4, m4a, wav and mpeg directly, so no conversion is needed.

Decisions (recorded for the owner):
- Primary model `gpt-4o-mini-transcribe` (cheaper, better accuracy than whisper-1). Retry once with `whisper-1` only when the primary fails with HTTP 404 or an error code of `model_not_found` (typically an account without access to the new model). Rate limits, 5xx and bad-audio errors are not retried, to avoid double billing and to surface real failures. Model names are constants in `lib/audio/transcribe.ts`.
- Client reuse: extract the `new OpenAI({ apiKey })` pattern already in `app/api/audio/process/route.ts` into `lib/audio/openaiClient.ts` (`getOpenAIClient()` returning `null` without a key), and use it from both routes. `process/route.ts` changes only its import. Its behaviour does not change.
- Limits (Vercel serverless request body cap is 4.5 MB): `MAX_AUDIO_BYTES = 4 * 1024 * 1024` (4 MiB, leaving room for multipart overhead) and `MAX_AUDIO_SECONDS = 300` (5 min). Size is checked from the `Content-Length` header first (before parsing the body) and again on `file.size`. Duration cannot be read reliably server-side without decoding, so it is enforced from an optional `durationSeconds` form field sent by the client, with the byte cap as the hard backstop (about 5 min at 128 kbps). Both are exported from `lib/audio/limits.ts` and documented in QUICK_START.md. The route also exports `maxDuration = 60`. Size and duration checks run before `enforceAiLimit`, so rejected uploads do not consume the daily quota.
- Privacy: log only operation names, status, model name and byte size. Never the transcript, the file, its name or the key. Client errors are generic (`"Failed to transcribe audio"`). The old `details: error.message` field is dropped. Missing key gives 503 `"Transcription is not configured"`.
- Dependencies: remove `whisper-node`, `ffmpeg-static`, `fluent-ffmpeg`, `@types/fluent-ffmpeg` after a grep confirms nothing else imports them (verified: only the transcribe route and its test). Also remove the `download-whisper` script entry, `scripts/download-whisper-model.js`, `lib/whisper-fix.ts`, `types/whisper-node.d.ts`, and regenerate `package-lock.json` with `npm install`. Delete `SETUP_WHISPER.md` and `MODEL_DOWNLOAD.md` (whisper-only docs).
- `/api/audio/test`: `checks = { mongodbUri, openaiKey }` and `ready = mongodbUri && openaiKey`. Still admin-only, booleans only.

**Legacy page removal.** Delete `app/inventory/`, `app/families/` (including its `__tests__`) and `app/app-demo/`. In `app/actions.ts` delete the `InventoryItem` interface, the "HOME INVENTORY CRUD" block (`getInventoryItems`, `createInventoryItem`, `canModifyInventoryItem`, `updateInventoryItem`, `deleteInventoryItem`, `markInventoryItemFinished`), and the "FAMILY OPERATIONS" block (`Family`, `createFamily`, `getFamilies`, `addMemberToFamily`, `removeMemberFromFamily`, `isUserInFamily`). A grep found no consumer outside those pages and `app/__tests__/actions.email-privacy.test.ts` (its `getFamilies` case and `families` fixture are removed). Navigation: remove the inventory and families links and `showFamilies` from `app/components/Navigation.tsx`. The three flags used only by those links (`social.families`, `navigation.inventory`, `navigation.families`) are removed from `lib/featureFlags.ts` and `lib/admin/flagMeta.ts`. The developer must grep for tests that enumerate flags and update them. Remove the `/app-demo` entry from `app/sitemap.ts`. `app/robots.ts` has no legacy entries (no change). There is no footer link to these routes (grep found none). The `app-demo` mention in `GuestHome.test.tsx` and `home-page.test.tsx` is a negative assertion (no link to register/signup/app-demo), which stays valid, so it is kept. `/crud` and everything the home page uses from it are untouched. Add a note to the SKILL pitfalls that `inventory` and `families` collections still exist in MongoDB, unused. **MongoDB data is left in place: no drop, no migration.** The `inventory` and `families` collections stay and can be dropped manually later.

**Indexes.** New `lib/db/indexes.ts` exports `ensureAppIndexes(db)`, following `lib/invites/indexes.ts`: memoised promise per process, idempotent `createIndex`, failures logged with `logger.warn` and swallowed, memo reset on failure so a later request retries. Each index is created in its own try/catch so one failure (e.g. a unique index blocked by existing duplicates) does not stop the rest. Callers do not wait on failures: `await ensureAppIndexes(db)` never rejects. It is invoked from the existing collection accessors of the hot paths: `answerScoreStore.getCollection`, `cvTopicStore` db helper, and in `app/actions.ts` from `getTopics`, `getNotes`, `getTasks` and `getAllUsersForAdmin` (developer picks the closest shared helper to avoid sprinkling). Existing `ai_usage` and `auth_rate_limits` indexes live in their stores and are not repeated. Existing invites indexes are untouched. `createIndex` with identical keys and options is a no-op in MongoDB, and `ensureAppIndexes` uses the same key shapes if any were created manually in Atlas (the developer should avoid giving custom names that conflict).

Indexes (all `createIndex`, background by default):
| Collection | Index | Serves |
| --- | --- | --- |
| `interviewAnswerScores` | `{ userId: 1, createdAt: -1 }` | recent scores per user (`answerScoreStore` line ~91) |
| `interviewAnswerScores` | `{ userId: 1, topicKey: 1 }` | per-topic scores (~105) |
| `interviewAnswerScores` | unique `{ userId: 1, sessionId: 1, turnIndex: 1 }` | idempotent upsert in `saveAnswerScores` and per-session find (~79) |
| `topics` | `{ userId: 1, source: 1, cvKey: 1 }` | CV lookup and the `cvKey` upsert in `cvTopicStore` (also prefix-serves `{userId, source}`) |
| `topics` | `{ userId: 1, subjectId: 1 }` | topics by user and subject |
| `notes` | `{ userId: 1 }` | notes by user |
| `tasks` | `{ userId: 1 }` | tasks by user |
| `tasks` | `{ createdBy: 1 }` | second branch of the tasks `$or` (also used by the admin aggregation) |
| `subjects` | `{ userId: 1, source: 1 }` | CV subject lookup and subjects by user |

The developer must confirm each shape against the actual query/sort at the call sites before finalising (for example add a sort key if `getTopics` sorts), and keep the list to the table above unless a query clearly needs another. `jobReadyState` is keyed by `_id` (no index needed). `ai_usage` and `auth_rate_limits`: already indexed, intentionally skipped.

**Admin N+1.** In `getAllUsersForAdmin`, after loading users (still all users, as there is no pagination today), collect `ids = users.map(u => u._id)` and run three aggregations in parallel:
- topics: `[{ $match: { userId: { $in: ids } } }, { $group: { _id: "$userId", n: { $sum: 1 } } }]`
- notes: same with the notes collection.
- tasks: a task counts for a user when `userId` or `createdBy` equals them (current semantics, each task once per user). Use `[{ $match: { $or: [{ userId: { $in: ids } }, { createdBy: { $in: ids } }] } }, { $project: { owners: { $setUnion: [ ["$userId"], ["$createdBy"] ] } } }, { $unwind: "$owners" }, { $match: { owners: { $in: ids } } }, { $group: { _id: "$owners", n: { $sum: 1 } } }]`.
Results go into `Map<string, number>` keyed by `_id.toString()` and users default to 0. Total queries are 4 (1 find plus 3 aggregates), constant. The output shape is unchanged. `getAdminStats` already uses global counts and is untouched. If a `$in` list is ever paged, the same code applies to the page's ids.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| app/api/audio/transcribe/route.ts | modify (rewrite) | OpenAI hosted transcription, limits, generic errors, `maxDuration` |
| app/api/audio/process/route.ts | modify | import shared `getOpenAIClient` only |
| app/api/audio/test/route.ts | modify | drop `whisperNode`; `ready` = mongodbUri && openaiKey |
| lib/audio/openaiClient.ts | create | shared client factory |
| lib/audio/limits.ts | create | `MAX_AUDIO_BYTES`, `MAX_AUDIO_SECONDS` |
| lib/audio/transcribe.ts | create | model constants, `transcribeAudio(buffer, name, type)` with the fallback |
| lib/whisper-fix.ts | delete | whisper-only |
| types/whisper-node.d.ts | delete | whisper-only |
| scripts/download-whisper-model.js | delete | whisper-only |
| package.json, package-lock.json | modify | remove whisper-node, ffmpeg-static, fluent-ffmpeg, @types/fluent-ffmpeg, `download-whisper` script |
| app/api/audio/__tests__/limits.test.ts | modify | drop whisper/ffmpeg mocks; cover the new route |
| app/api/audio/__tests__/test-route.test.ts | modify | new check shape |
| app/api/audio/__tests__/transcribe.test.ts | create | route tests (OpenAI mocked) |
| app/inventory/ , app/families/ , app/app-demo/ | delete | pages, layouts, `app/families/__tests__/page.test.tsx` |
| app/actions.ts | modify | remove inventory and family actions/types; N+1 fix; index hook |
| app/__tests__/actions.email-privacy.test.ts | modify | remove `getFamilies` test and `families` fixture |
| app/__tests__/actions.admin.test.ts | modify | fake db needs `aggregate`; add count tests |
| app/components/Navigation.tsx | modify | remove Inventory/Families links and `showFamilies` |
| app/sitemap.ts | modify | remove `/app-demo` |
| lib/featureFlags.ts, lib/admin/flagMeta.ts | modify | remove the three dead flags (plus any flag-enumerating tests) |
| lib/db/indexes.ts | create | `ensureAppIndexes` |
| lib/db/__tests__/indexes.test.ts | create | index tests |
| lib/interview/answerScoreStore.ts, lib/jobReady/cvTopicStore.ts | modify | call `ensureAppIndexes`; update the "not created automatically" comment |
| QUICK_START.md | modify | audio section: hosted transcription, limits, no model download |
| SETUP_WHISPER.md, MODEL_DOWNLOAD.md | delete | obsolete |
| .claude/skills/denotes-project/SKILL.md | modify | stack, commands, layout, env (`OPENAI_API_KEY` now used for transcription), pitfalls, drop inventory/families mentions |
| SECURITY_NOTES.md | modify | note the upload limits, hosted audio handling and no logging of audio/transcripts (if it covers audio/AI) |
| docs/LLD.md | modify | remove whisper, inventory and families references |
| specs/LAUNCH_PLAN.md | modify | Day 3 status `done`; note that `/crud` was kept on purpose |

## Data Model
No schema changes. New indexes only (table above). `inventory` and `families` collections are no longer read or written by the app, and their data is left untouched. No drop, no migration.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| POST /api/audio/transcribe | Yes (session; 401 otherwise) | multipart `audio` file (<= 4 MiB), optional `durationSeconds` (<= 300) | `{ transcription }`; 400 missing/empty file; 413 over limit; 429 daily limit; 503 not configured; 500 generic |
| GET /api/audio/test | Yes + admin | none | `{ ready, checks: { mongodbUri, openaiKey } }` booleans |
| POST /api/audio/process | Yes | unchanged | unchanged |
| getAllUsersForAdmin | Yes + admin (unchanged) | none | same `AdminUser[]`, 4 queries total |
| Removed: getInventoryItems, createInventoryItem, updateInventoryItem, deleteInventoryItem, markInventoryItemFinished, createFamily, getFamilies, addMemberToFamily, removeMemberFromFamily, isUserInFamily | n/a | n/a | n/a |

## UI
No new UI. Server-side only changes plus removal of three routes and their nav links. `app/audio-notes/page.tsx` keeps calling `/api/audio/test`. It only reads `ready` and `checks.mongodbUri`, so it needs no change. `AudioRecorder` is untouched (browser speech recognition).

## Feature Flag / Env
- No new flag. Three dead flags removed (`NEXT_PUBLIC_FF_FAMILIES`, `NEXT_PUBLIC_FF_NAV_INVENTORY`, `NEXT_PUBLIC_FF_NAV_FAMILIES`). Delete any mention in FEATURE_FLAGS.md if present. `AI_LIMIT_AUDIO_PER_DAY` stays.
- No new env var. `OPENAI_API_KEY` (already set on Vercel) is now required for transcription as well as audio AI processing. Update the skill env list and QUICK_START.md accordingly.
- Owner action (from LAUNCH_PLAN.md): confirm OpenAI usage is billed to this key and set a spending cap.

## Developer adjustments
- **`interviewAnswerScores` `{ userId, sessionId, turnIndex }` is a plain, non-unique index (not unique as originally specified).** The only writer is `saveAnswerScores`, and it does upsert keyed on exactly those three fields (`bulkWrite` of `updateOne` with `upsert: true`, `$setOnInsert`). But no unique index has ever existed in production (the old comment only recommended one, with a different key), and an upsert without a unique index is not atomic: two concurrent retries can both insert. Existing production data may therefore already hold duplicates, which would make a unique build fail, and once it exists a racing upsert would raise a duplicate-key error from `bulkWrite` where it previously succeeded. A unique index can be added later after a duplicate check and cleanup.
- **Extra index `tasks { assignedTo: 1 }`.** `getTasks` matches `$or` of `userId`, `createdBy` and `assignedTo`; without an index on the third branch MongoDB cannot use an index for the `$or` and still scans the collection.
- `ensureAppIndexes` is hooked into `answerScoreStore.getCollection`, the `cvTopicStore` `getDb` helper, and `getTasks`, `getTopics`, `getNotes` and `getAllUsersForAdmin` in `app/actions.ts`.
