# Tasks: api-error-logging

## Implementation Checklist
- [x] Create `lib/logger.ts`: level filtering via `LOG_LEVEL`, `logger.error|warn|info`, `logError(scope, err, ctx)`, error normalisation, never throws
- [x] In `lib/logger.ts`: key-based `redact()` with depth limit and circular guard, `scrubString()` for secret patterns and emails, string truncation
- [x] Add `lib/__tests__/logger.test.ts` covering the logger (see test.md)
- [x] `lib/email.ts`: log SMTP failures via logger (no recipient, subject or body)
- [x] `lib/auth.ts`: log both authorize/adapter catches (no email, no password)
- [x] `lib/rag/generator.ts`: convert Gemini/Groq warn/error logs, include provider and HTTP status
- [x] `lib/rag/loader.ts`: convert console.warn calls
- [x] `lib/rag/ingest.ts`: convert background re-index failure log
- [x] `lib/rag/pipeline.ts` and `lib/rag/vectorStore.ts`: log Upstash failures at the boundary, then re-throw (behaviour unchanged)
- [x] `lib/interview/generator.ts`: convert console calls
- [x] `lib/interview/insightsGenerator.ts`: convert console calls
- [x] `lib/interview/revisionTipGenerator.ts`: convert console calls
- [x] `app/api/rag/chat/route.ts`: use logError with userId and status
- [x] `app/api/rag/chat/reset/route.ts`: add error logging
- [x] `app/api/rag/ingest/route.ts`: use logError; do not log the ingest secret
- [x] `app/api/rag/health/route.ts`: use logError
- [x] `app/api/audio/transcribe/route.ts`: log all 7 catch blocks
- [x] `app/api/audio/process/route.ts`: warn on OpenAI fallback, error on outer catch
- [x] `app/api/audio/test/route.ts`: log in catch
- [x] `app/api/interview/start/route.ts`: use logError
- [x] `app/api/interview/resume/route.ts`: add try/catch with logging and a 500 JSON response
- [x] `app/api/auth/verify-email/route.ts`: use logError (no token in context)
- [x] `app/api/auth/[...nextauth]/route.ts`: wrap handlers, log and re-throw
- [x] `app/actions.ts`: convert every console.error/warn to logError with action scope and userId (split by section if large; includes bare `console.error(e)` at line 94)
- [x] `app/interview-actions.ts`: convert console calls
- [x] `app/rag-actions.ts`: convert console calls
- [x] `app/feature-flags-actions.ts`: convert console calls
- [x] `app/interview-progress-actions.ts`: convert console calls
- [x] `app/interview-learning-plan-actions.ts`: convert console calls
- [x] Update existing tests that assert on `console.error` calls, if any, to assert on the logger instead
- [x] Add `LOGGING.md` and a pointer from FEATURE_FLAGS.md or QUICK_START.md

## Notes
- Order: logger and its tests first, then lib/ modules, then API routes, then server actions, then docs.
- Behaviour must not change: keep every return value, thrown error and response body as is. Only replace or add log calls.
- Never pass request bodies, note/topic content, transcripts, prompts, LLM output, passwords, tokens, keys or emails as context. Pass IDs, counts, lengths, status codes.
- Do not import `lib/logger.ts` from client components or hooks (`useRagChat`, `useInterviewMedia`).
- Grep afterwards: `grep -rn "console\.\(error\|warn\)" app lib --include=*.ts --include=*.tsx` should show only the logger itself and client-side files.
- Existing tests may spy on `console.error`; check before converting.
