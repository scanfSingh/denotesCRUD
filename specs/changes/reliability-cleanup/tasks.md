# Tasks: reliability-cleanup

## Implementation Checklist
- [x] Create `lib/audio/limits.ts` exporting `MAX_AUDIO_BYTES` (4 MiB) and `MAX_AUDIO_SECONDS` (300).
- [x] Create `lib/audio/openaiClient.ts` with `getOpenAIClient()` (null without `OPENAI_API_KEY`), and switch `app/api/audio/process/route.ts` to import it.
- [x] Create `lib/audio/transcribe.ts` with model constants, `transcribeAudio()` (primary `gpt-4o-mini-transcribe`, one retry with `whisper-1` only on 404 / `model_not_found`) and a `isModelNotFound(err)` helper.
- [x] Rewrite `app/api/audio/transcribe/route.ts` (auth, Content-Length and file-size check, `durationSeconds` check, `enforceAiLimit("audio")`, 503 without key, generic errors, `maxDuration = 60`, no logging of transcript/audio/key).
- [x] Update `app/api/audio/test/route.ts` checks (`mongodbUri`, `openaiKey`; `ready` from both).
- [x] Delete `lib/whisper-fix.ts`, `types/whisper-node.d.ts`, `scripts/download-whisper-model.js`.
- [x] Remove `whisper-node`, `ffmpeg-static`, `fluent-ffmpeg`, `@types/fluent-ffmpeg` and the `download-whisper` script from `package.json`, run `npm install` to refresh `package-lock.json`, and grep to confirm no remaining imports.
- [x] Create `lib/db/indexes.ts` (`ensureAppIndexes`, per-index error isolation, memoised, test reset helper) with the indexes from design.md. Verify each shape against the call-site queries and sorts.
- [x] Call `ensureAppIndexes` from `lib/interview/answerScoreStore.ts`, `lib/jobReady/cvTopicStore.ts` and the topics/notes/tasks/admin entry points in `app/actions.ts`. Update the stale "not created automatically" comment.
- [x] Rewrite the per-user counting in `getAllUsersForAdmin` with three `$group` aggregations (`$in` on the user ids; tasks via `userId`/`createdBy` union), keeping the output shape.
- [x] Grep that nothing else uses inventory/family code, then delete `app/inventory/`, `app/families/` (with `__tests__`) and `app/app-demo/`.
- [x] Remove the inventory and family types and actions from `app/actions.ts` (`InventoryItem`, inventory CRUD block, `Family`, family block).
- [x] Remove the Inventory and Families links and `showFamilies` from `app/components/Navigation.tsx` (desktop and mobile). Leave the Tasks (`/crud`) link.
- [x] Remove the `/app-demo` entry from `app/sitemap.ts` (keep `/crud`), and confirm `app/robots.ts` and the footer have nothing to remove.
- [x] Remove the `social.families`, `navigation.inventory` and `navigation.families` flags from `lib/featureFlags.ts` and `lib/admin/flagMeta.ts`, and fix any test or doc that enumerates them.
- [x] Update `app/__tests__/actions.email-privacy.test.ts` (drop `getFamilies` case and `families` fixture).
- [x] Tests: add/modify tests per test.md (transcribe route, test route, limits test, indexes, admin counts).
- [x] Docs: rewrite the QUICK_START.md audio section (no model download; hosted transcription; `OPENAI_API_KEY`; size/duration limits; `AI_LIMIT_AUDIO_PER_DAY`).
- [x] Docs: delete SETUP_WHISPER.md and MODEL_DOWNLOAD.md. Update `.claude/skills/denotes-project/SKILL.md` (stack, commands, layout, env, pitfalls, legacy collections note), `docs/LLD.md`, and SECURITY_NOTES.md (if relevant).
- [x] Set `specs/LAUNCH_PLAN.md` Day 3 to `done` with a note that `/crud` was kept on purpose.
- [x] Run `npx tsc --noEmit`, `npm test`, `npm run build`.

## Notes
- Order: lib/audio helpers, then the route, then deleting whisper files and deps (the old route and tests import them, so rewrite those first), then indexes, then admin aggregation, then legacy deletion, then tests and docs.
- Do NOT delete `/crud`, `getTasks` or the tasks actions. The home page and Navigation depend on them.
- `limits.test.ts` currently mocks the removed modules, so jest will fail on it until it is updated.
- Do not drop the `inventory`/`families` collections.
- Never log request bodies, transcripts, audio bytes or keys in the transcribe path.
- The existing admin test uses an in-memory fake db: it needs an `aggregate` implementation, or switch to an `aggregate` mock that records calls.
