# Test Plan: launch-safety

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Defaults and env overrides | `getAiLimit` returns defaults; `AI_LIMIT_RAG_PER_DAY=5` returns 5; "abc", "0", "-3", "" fall back to default | lib/aiLimits/__tests__/config.test.ts | none (set/restore process.env) |
| 2 | Atomic upsert counter with TTL | `incrementUsage` calls `findOneAndUpdate` once with filter `{userId, feature, day}`, `$inc: {count: 1}`, `$setOnInsert.expiresAt`, `upsert: true`; duplicate-key error retried once; `ensureAiUsageIndexes` creates unique compound and TTL (`expireAfterSeconds: 0`) indexes once | lib/aiLimits/__tests__/store.test.ts | `@/lib/mongodb` (fake collection) |
| 3 | N calls pass, N+1 refused, new day resets | with limit 3: calls 1-3 resolve, call 4 throws `AiLimitError`; with a `now` on the next UTC day the key differs and the call passes; `resetsAt` is next 00:00 UTC | lib/aiLimits/__tests__/guard.test.ts | `@/lib/mongodb`, `@/app/actions` (isCurrentUserAdmin false) |
| 4 | Admins exempt | admin never throws and `findOneAndUpdate` is not called | lib/aiLimits/__tests__/guard.test.ts | `@/app/actions` (true), `@/lib/mongodb` |
| 5 | Fail closed | Mongo rejection makes `enforceAiLimit` reject (no resolve) | lib/aiLimits/__tests__/guard.test.ts | `@/lib/mongodb` rejecting |
| 6 | Interview start / answer / end / insights / plan / tip check limit first | when guard throws, route returns 429 or action returns `{success:false, code}`; `generateInterviewTurn`, `generateLearningInsights`, `generateRevisionTip` not called; `answerLastTurn` not called for a blocked answer | app/api/interview/__tests__/start-limit.test.ts, app/__tests__/interview-limits.actions.test.ts | `@/lib/aiLimits/guard`, `@/lib/auth`, `@/app/actions`, `@/lib/interview/*` stores, generators |
| 7 | CV routes check `cv` limit | blocked: 429, `planCv`/`runBatch` not called; allowed: proceeds | app/api/job-ready/__tests__/cv-limit.test.ts | `@/lib/auth`, `@/lib/aiLimits/guard`, `@/lib/jobReady/*`, `@/lib/interview/*` |
| 8 | RAG chat checks `rag` limit | blocked: 429 not 503, `chat` not called; allowed: normal 200 | app/api/rag/chat/__tests__/route-limit.test.ts | `@/lib/auth`, `@/lib/aiLimits/guard`, `@/lib/rag/pipeline` |
| 9 | Audio process/transcribe check `audio` limit | process: blocked on OpenAI path gives 429 and `openai.chat.completions.create` not called; skipAI path not limited; transcribe: 429 before whisper/ffmpeg | app/api/audio/__tests__/limits.test.ts | `@/lib/auth`, `@/lib/aiLimits/guard`, `openai`, `whisper-node`, `fluent-ffmpeg`, `fs/promises`, `@/lib/whisper-fix` |
| 10 | 429 shape and message | `aiLimitResponse` gives status 429, body `{error, code:"AI_LIMIT_REACHED", feature, resetsAt}`, `Retry-After` header; message equals "You've reached today's limit for <label>. It resets at 00:00 UTC." for each feature | lib/aiLimits/__tests__/guard.test.ts | none |
| 11 | Gemini key in header, not URL (5 call sites) | for each generator, the mocked `fetch` is called with a URL that has no `key=` and not the key value, and `headers["x-goog-api-key"]` equals the key | lib/ai/__tests__/gemini.test.ts, lib/rag/__tests__/generator.gemini-header.test.ts, lib/interview/__tests__/gemini-header.test.ts, lib/jobReady/__tests__/llm.gemini-header.test.ts | global `fetch`, `openai` SDK, config modules |
| 12 | Key never logged | on a Gemini 500 whose body echoes the key, thrown error messages and every `console.*`/`logError`/`logWarn` call contain no key; `redactSecret` replaces it | lib/ai/__tests__/gemini.test.ts and the generator tests above | global `fetch`, `@/lib/logger`, console spies |
| 13 | `/api/audio/test` 401/403/booleans | signed out 401; non-admin 403; admin 200 with every value (recursively) a boolean and no strings; failure path returns generic 500 without `error.message` | app/api/audio/__tests__/test-route.test.ts | `@/lib/auth`, `@/app/actions` |
| 14 | Audio notes page tolerant of 403 / admin | with fetch to `/api/audio/test` returning 403 no error banner and no "not ready" indicator; with `{ready:true,...}` the ready indicator shows | app/audio-notes/__tests__/page.api-status.test.tsx | global `fetch`, server actions, `featureFlags` |
| 15 | UI shows friendly limit message | RAG hook sets `error` to the 429 `error` text; CV upload hook sets error from 429 body; audio page shows limit error on 429 from process | lib/__tests__/useRagChat.limit.test.ts, app/components/home/__tests__/useCvUpload.limit.test.tsx, app/audio-notes/__tests__/page.api-status.test.tsx | global `fetch`, RTL `renderHook`/`render` |
| 16 | Docs updated | not unit-tested (see Notes) | n/a | n/a |
| 17 | Tests mock Mongo and all external APIs | enforced by review of every new test file (no real `MONGODB_URI`, no network) | all | n/a |

## Notes
- Criterion 16 (docs) cannot be meaningfully unit-tested; the reviewer verifies FEATURE_FLAGS.md and QUICK_START.md by reading them and records it as an explicit gap.
- The visual look of the limit message in `app/mock-interview/page.tsx` is not unit-tested beyond asserting the action returns the right `error` string; if no existing test harness renders it cheaply, record that as a gap.
- Index creation against a real MongoDB (TTL actually deleting documents) is not testable with mocks; only the index definitions are asserted.
- Use `getByRole` over `getByTestId` over `getByText` in component tests; plain Jest for lib/routes/actions.
