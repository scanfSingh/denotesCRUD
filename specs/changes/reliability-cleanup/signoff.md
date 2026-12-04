# Signoff: reliability-cleanup

Generated: 2026-12-04
Branch: feature/reliability-cleanup

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | 0 unticked items |
| 2 Spec conformance | ✅ | No stale imports of deleted code (grep clean outside negative-assertion tests). Accepted deviations: non-unique interviewAnswerScores index, extra tasks.assignedTo index |
| 3 Acceptance criteria | ✅ | See below |
| 4 Safety & hygiene | ✅ | Transcribe route checks session; generic errors; no transcript/audio/key logged; no new env vars; no console.log |
| 5 Jest | ✅ | 212 suites, 2292 tests pass |
| 6 tsc + build | ✅ | tsc exit 0; `npm run build` exit 0 |

## Acceptance Criteria
- [x] 401 signed out / 400 no file — `app/api/audio/transcribe/route.ts:17-19,34-36`
- [x] Primary model gpt-4o-mini-transcribe, returns `{ transcription }` — `lib/audio/transcribe.ts:4,29`, route:68
- [x] Fallback to whisper-1 only on 404/model_not_found — `lib/audio/transcribe.ts:8-12,30-34`
- [x] `enforceAiLimit(..., "audio")` before OpenAI; 429 via `aiLimitResponse` — route:57,65
- [x] 413 for oversize (header and file) before guard; 400 empty — route:27-39
- [x] `durationSeconds` > 300 gives 413; constants in `lib/audio/limits.ts:2,4`
- [x] Missing key gives 503 — route:22-25
- [x] Generic errors, no sensitive logging — route:69-77
- [x] Whisper/ffmpeg deps, scripts, files removed — `package.json`, deletions in diff, `lib/__tests__/no-local-whisper.test.ts`
- [x] `/api/audio/test` booleans `mongodbUri`, `openaiKey` — `app/api/audio/test/route.ts:20-28`
- [x] inventory, families, app-demo deleted; `/crud` intact (`app/crud/page.tsx`, layout, tests present)
- [x] Inventory/family actions and types removed — `app/__tests__/actions.legacy-removed.test.ts`
- [x] Nav links, sitemap entry and the 3 flags removed; Tasks link kept — `Navigation.tsx` diff, `app/sitemap.ts`, `lib/featureFlags.ts`
- [x] `ensureAppIndexes`, once per process, non-throwing — `lib/db/indexes.ts:33-57`; hooked at `app/actions.ts:490,834,1700,2293`, `answerScoreStore.ts:33`, `cvTopicStore.ts:18`
- [x] No index on ai_usage / auth_rate_limits / invites — `lib/db/indexes.ts:13-26`
- [x] Admin: 1 find + 3 aggregations, no per-user countDocuments — `app/actions.ts:2299-2330`
- [x] Admin output shape and semantics unchanged (topics/notes by userId; tasks by userId OR createdBy via $setUnion, counted once per owner; default 0) — `app/actions.ts:2321-2358`
- [x] Docs updated (QUICK_START, SKILL, SECURITY_NOTES, LLD; SETUP_WHISPER/MODEL_DOWNLOAD deleted) and LAUNCH_PLAN Day 3 done — `lib/__tests__/docs-reliability.test.ts`

## Known issues
- Manual checks still needed (fakes cannot cover them, per test.md): real index creation on a dev DB, admin Users page counts vs. the old behaviour on live Mongo, and real OpenAI transcription and model access.
- Nit, non-blocking: `lib/featureFlags.ts` keeps orphaned doc comments ("Families = separate app", "Inventory = separate app") where the flags were removed. Tidy when next touched.
- Owner action: set the OpenAI spending cap (LAUNCH_PLAN.md).
