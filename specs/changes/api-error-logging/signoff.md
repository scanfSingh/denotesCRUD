# Signoff: api-error-logging

Generated: 2026-11-28
Branch: feature/api-error-logging

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | PASS | All tasks `[x]` |
| 2 Spec conformance | PASS | No hallucinated imports; files match design. pipeline.ts untouched: Upstash logging is done in vectorStore.ts (`withUpstashLogging`) which pipeline calls |
| 3 Acceptance criteria | PASS | See below; no tests deleted or skipped |
| 4 Safety & hygiene | PASS | No secrets, no stray console in server code (remaining console.* are client pages/components only); no client import of logger; LOG_LEVEL documented |
| 5 Jest | PASS | 37 suites, 202 tests |
| 6 tsc + build | PASS | Both exit 0 |

## Acceptance Criteria
- [x] Logger emits one JSON line, error/warn/info map to console.error/warn/log — `lib/logger.ts` (emit, ~L117-150), test `lib/__tests__/logger.test.ts:22`
- [x] Error normalisation, non-Error throwables — `lib/logger.ts` normalizeError; test `logger.test.ts:37,47`
- [x] Key redaction (any depth, case-insensitive), circular, truncation — `lib/logger.ts` SENSITIVE_KEY / redact; test `logger.test.ts:61,75`
- [x] Secret substring scrubbing — `lib/logger.ts` SCRUB_PATTERNS; test `logger.test.ts:87`
- [x] Never throws — try/catch in emit; test `logger.test.ts:106`
- [x] LOG_LEVEL, silent, invalid falls back to info — `lib/logger.ts` currentLevel (read per call); test `logger.test.ts:120`
- [x] All routes log on error paths; resume wrapped (500 JSON), nextauth logs and re-throws — `app/api/interview/resume/route.ts`, `app/api/auth/[...nextauth]/route.ts`; tests `app/api/__tests__/error-logging.test.ts:75,83,90`
- [x] Server action catches use logError with action scope and userId — `app/actions.ts` (53 sites with `userId: logUserId`) and the five other action files; tests `app/__tests__/action-error-logging.test.ts`, `actions.error-logging.test.ts`
- [x] Outbound failures log provider/operation — `lib/rag/generator.ts`, `lib/rag/vectorStore.ts`, `lib/email.ts`, `lib/interview/*`, `app/api/audio/process/route.ts`; tests `lib/rag/__tests__/*logging*`, `lib/__tests__/email.logging.test.ts`
- [x] No sensitive content in log context — contexts reviewed (IDs, status, provider, operation, url for loader only); sentinel tests in the api and actions test files
- [x] Behaviour unchanged except resume 500 — diffs show only log substitutions and the resume wrapper
- [x] LOG_LEVEL documented, pointer added — `LOGGING.md`, `FEATURE_FLAGS.md:109`

## Review notes
- Vercel visibility: logger writes only via console.error/warn/log, one JSON line, synchronous, no imports, Edge-safe. LOGGING.md covers viewing/filtering in Vercel, retention and Log Drains.
- No-feature-flag decision: justified (server-only, behaviour-neutral; NEXT_PUBLIC flags are build-time client flags; LOG_LEVEL is a runtime kill switch).
- Additions beyond the design (`logWarn`, email/notes key redaction, hoisted `logUserId`) are safe and documented in LOGGING.md; they widen redaction and do not change behaviour. Note the `message` and `email` keys are redacted only on exact match so `messageId` is retained.

## Known issues
- `lib/rag/loader.ts` logs the fetched URL as context (admin-supplied ingest URLs; `token=`/`key=` query pairs are scrubbed). Low risk, accepted.
- Test.md gaps (per-catch exhaustive tests, Vercel ingestion) are as recorded in its Notes.
