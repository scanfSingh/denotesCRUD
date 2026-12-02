# Design: launch-safety

## Approach
Add a small, reusable limiter in `lib/aiLimits/`: config (defaults plus env overrides), a Mongo-backed counter (`ai_usage` collection), and a guard `enforceAiLimit(userId, feature)` that skips admins, atomically increments the counter, and throws a typed `AiLimitError` once the count exceeds the limit. Routes catch it via `aiLimitResponse(error)` (429 JSON plus `Retry-After`); server actions catch it and return `{ success: false, error, code }`. Each paid call site calls the guard after auth and cheap validation but before the paid call.

Gemini calls move to a shared helper `lib/ai/gemini.ts` (`geminiUrl(model)` without a key, `geminiHeaders(apiKey)` with `x-goog-api-key`) used by all five call sites. `/api/audio/test` becomes admin-only with an all-boolean body. Docs are updated.

Decisions made in automatic mode:
- Four features only: `interview`, `cv`, `rag`, `audio`. The learning plan, insights and revision-tip LLM calls count against `interview` (they are interview-derived and must not be unmetered). Each interview start, each submitted answer, and `endInterviewEarly` costs 1.
- Defaults (requests per UTC day): `interview` 60, `cv` 20 (a CV costs one plan call plus several batch calls), `rag` 50, `audio` 30. Env: `AI_LIMIT_INTERVIEW_PER_DAY`, `AI_LIMIT_CV_PER_DAY`, `AI_LIMIT_RAG_PER_DAY`, `AI_LIMIT_AUDIO_PER_DAY`. Invalid/missing/non-positive values use the default. Config is read at call time (not module load) so tests and env changes apply.
- A blocked attempt still increments the counter (no decrement); simpler and only makes abuse costlier. Counter is incremented before the paid call and not refunded if the call fails (conservative).
- Fail closed: if Mongo errors while counting, throw (callers' existing catch returns a generic error); the paid call is not made. Exception: a duplicate-key race on first upsert is retried once.
- Admin check reuses `isCurrentUserAdmin()` (session based, same user). Admins create no counter docs.
- Guard placement: after auth and input validation, so malformed requests do not burn quota. In `submitInterviewAnswer` it runs before `answerLastTurn`, so a blocked answer is not saved as answered. In `/api/job-ready/cv` it runs after `startUpload` (existing cooldown/daily cap stay); blocked users then also stop being able to upload that day.
- `/api/audio/transcribe` uses local whisper (CPU, not paid) but is limited as requested to protect the server.
- No feature flag (always-on safety control). `/api/interview/resume` must be checked by the developer: if it makes no LLM call it needs no guard.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| types/aiLimits.ts | add | `AiFeature`, `AI_LIMIT_ERROR_CODE`, `AiLimitInfo` types (no runtime deps) |
| lib/aiLimits/config.ts | add | `AI_FEATURES`, `DEFAULT_LIMITS`, `getAiLimit(feature)`, `AI_FEATURE_LABELS` |
| lib/aiLimits/store.ts | add | `incrementUsage(userId, feature, day)` atomic upsert; `ensureAiUsageIndexes()` (memoized) |
| lib/aiLimits/guard.ts | add | `AiLimitError`, `enforceAiLimit`, `aiLimitMessage`, `nextUtcMidnight`, `aiLimitResponse`, `aiLimitActionResult` |
| lib/ai/gemini.ts | add | `geminiUrl`, `geminiHeaders`, `redactSecret` |
| lib/rag/generator.ts | modify | line 64: header instead of `?key=` |
| lib/jobReady/llm.ts | modify | line 23: same |
| lib/interview/generator.ts | modify | line 146: same |
| lib/interview/insightsGenerator.ts | modify | line 150: same |
| lib/interview/revisionTipGenerator.ts | modify | line 43: same |
| app/api/interview/start/route.ts | modify | guard `interview` before `generateInterviewTurn`; 429 |
| app/interview-actions.ts | modify | guard in `submitInterviewAnswer`, `endInterviewEarly`, `generateMyLearningInsights` |
| app/interview-learning-plan-actions.ts | modify | guard in `generateMyLearningPlan` |
| app/interview-progress-actions.ts | modify | guard in `getMyRevisionTip` |
| app/api/job-ready/cv/route.ts | modify | guard `cv` after `startUpload`, before `planCv` |
| app/api/job-ready/cv/generate/route.ts | modify | guard `cv` before `planCv` / `runBatch` |
| app/api/rag/chat/route.ts | modify | guard `rag` before `chat()`; 429 not 503 |
| app/api/audio/process/route.ts | modify | guard `audio` only on the OpenAI path |
| app/api/audio/transcribe/route.ts | modify | guard `audio` after auth, before reading/transcribing |
| app/api/audio/test/route.ts | modify | 401/403, boolean-only body, generic 500 |
| app/audio-notes/page.tsx | modify | read `ready`/`checks`; hide indicator on 401/403; show limit error on 429 from process (still save basic note) |
| lib/useRagChat.ts | none expected | already surfaces `data.error`; verify 429 text shows |
| app/components/home/useCvUpload.ts | none expected | already surfaces `json.error`; verify |
| app/mock-interview/page.tsx | none expected | start throws `data.error`; actions show `result.error`; verify |
| FEATURE_FLAGS.md | modify | add `NEXT_PUBLIC_FF_INTERVIEW` entry (must be `true` in production) and AI limit env vars |
| QUICK_START.md | modify | new "Production checklist" and "AI usage limits" sections |
| .claude/skills/denotes-project/SKILL.md | modify | add `AI_LIMIT_*` to env var names list |
| lib/aiLimits/__tests__/*, lib/ai/__tests__/*, app/api/**/__tests__/*, app/__tests__/*, app/audio-notes/__tests__/* | add/modify | see test.md |

## Data Model
New collection `ai_usage` (database from `client.connect().db()`):
```
{ _id, userId: string, feature: "interview"|"cv"|"rag"|"audio", day: "YYYY-MM-DD" (UTC), count: number, expiresAt: Date }
```
- Atomic: `findOneAndUpdate({ userId, feature, day }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: <next UTC midnight + 2 days> } }, { upsert: true, returnDocument: "after" })`.
- Indexes (created once per process by `ensureAiUsageIndexes`): unique `{ userId: 1, feature: 1, day: 1 }`; TTL `{ expiresAt: 1 }` with `expireAfterSeconds: 0`.
- `userId` stored as the session id string (not ObjectId) to avoid conversion failures.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `enforceAiLimit(userId, feature, now?)` (lib) | caller has authed | user id, feature | resolves `{ limit, used, remaining }` (admins: `{ exempt: true }`); throws `AiLimitError { feature, limit, resetsAt }` |
| POST /api/interview/start | yes (existing) | unchanged | adds 429 `{ error, code: "AI_LIMIT_REACHED", feature, resetsAt }` + `Retry-After` |
| POST /api/job-ready/cv, /cv/generate | yes (existing) | unchanged | adds same 429 |
| POST /api/rag/chat | yes (existing) | unchanged | adds same 429 (checked before the generic 503 catch) |
| POST /api/audio/process, /transcribe | yes (existing) | unchanged | adds same 429 |
| GET /api/audio/test | yes + admin | none | 401 `{error}` signed out; 403 `{error}` non-admin; 200 `{ ready: boolean, checks: { whisperNode: boolean, mongodbUri: boolean, openaiKey: boolean } }`; 500 `{ error: "Internal server error" }` |
| submitInterviewAnswer, endInterviewEarly, generateMyLearningInsights, generateMyLearningPlan, getMyRevisionTip | yes (existing) | unchanged | adds `{ success: false, error, code: "AI_LIMIT_REACHED" }` variant |

Gemini: URL `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`, header `x-goog-api-key: <key>` plus `Content-Type`. Error messages continue to use status and a truncated body; `redactSecret` strips the key from any string before it is thrown or logged. Never log the URL-with-headers, request init, or `process.env`.

## UI
No new components. Existing error surfaces display the server `error` text: RAG chat (`lib/useRagChat.ts`), home CV upload (`useCvUpload.ts`), mock interview start/answer/plan/tips (`app/mock-interview/page.tsx`). Audio notes page (client component, already) changes: tolerate 401/403 from `/api/audio/test` by hiding the indicator, read `ready`/`checks` (booleans), and on a 429 from `/api/audio/process` call `setError(json.error)` while still saving the basic note. Message copy is generated once in `aiLimitMessage` so every surface is consistent.

## Feature Flag / Env
- Flag: None.
- New env vars (document in QUICK_START.md and FEATURE_FLAGS.md; optional, defaults apply): `AI_LIMIT_INTERVIEW_PER_DAY` (60), `AI_LIMIT_CV_PER_DAY` (20), `AI_LIMIT_RAG_PER_DAY` (50), `AI_LIMIT_AUDIO_PER_DAY` (30). Server-side only, not `NEXT_PUBLIC_`.
- Docs must state `NEXT_PUBLIC_FF_INTERVIEW=true` is required in production (build-time inlined; redeploy). The Vercel variable itself is set by the orchestrator.
