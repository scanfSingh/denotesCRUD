# Test Plan: api-error-logging

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | One JSON line per call with level, timestamp, scope, message | Spy on console.error/warn/log; each call yields exactly one string that JSON.parses with the fields; level to console method mapping is right; timestamp is ISO | lib/__tests__/logger.test.ts | jest.spyOn console |
| 2 | Error normalisation | Error gives name, message, stack; string, object, null, undefined throwables do not throw and yield a message | lib/__tests__/logger.test.ts | console spy |
| 3 | Sensitive-key redaction, nested, case-insensitive, circular, truncation | `{Password, nested:{apiKey}, note}` becomes "[REDACTED]"; circular object does not throw; long string truncated | lib/__tests__/logger.test.ts | console spy |
| 4 | Secret substrings scrubbed in messages and stacks | Error with Bearer token, `sk-`, `gsk_`, `AIza` key, mongodb URI credentials and `token=` query is logged masked | lib/__tests__/logger.test.ts | console spy |
| 5 | Logger never throws | Console method that throws, or a getter that throws in context, does not propagate | lib/__tests__/logger.test.ts | console spy that throws |
| 6 | LOG_LEVEL filtering | `silent` emits nothing; `error` suppresses warn/info; invalid value behaves as `info` (re-import module with `jest.resetModules` or read env per call) | lib/__tests__/logger.test.ts | process.env |
| 7 | Routes log on error paths and keep responses | For rag/chat, rag/ingest, rag/health, audio/process, interview/start, interview/resume: force a dependency to reject; the response status and body equal the pre-change values and `logError`/console emitted once with the route scope | app/api/__tests__/error-logging.test.ts | `@/lib/auth`, `@/lib/rag/pipeline`, `@/lib/interview/resumeStore`, `@/lib/logger` |
| 8 | interview/resume wrapped; nextauth logs and re-throws | resume returns 500 JSON when store rejects; success path unchanged; nextauth wrapper re-throws the original error after logging | app/api/__tests__/error-logging.test.ts | `@/lib/auth`, `@/lib/interview/resumeStore` |
| 9 | Server actions log in catch with name and userId, behaviour unchanged | For one representative action per file (interview-actions, rag-actions, feature-flags-actions, progress, learning-plan, actions.ts): force Mongo to reject; logger called with `action/<name>` and userId; return/throw identical to before | app/__tests__/action-error-logging.test.ts (extend existing action tests where they already mock Mongo) | `@/lib/mongodb`, `@/lib/auth`, `@/lib/logger` |
| 10 | Outbound failures log provider and operation | generator: Gemini 429 logs warn with provider gemini then falls back; Groq failure logs error provider groq; email failure logs provider smtp; Upstash rejection logs provider upstash-vector | lib/rag/__tests__/generator.logging.test.ts, lib/__tests__/email.logging.test.ts | global fetch, `openai`, `nodemailer`, `@upstash/vector`, `@/lib/logger` |
| 11 | No sensitive data in log calls | Call actions/routes with a body/note containing a sentinel string (e.g. "SECRET-NOTE-123", a fake password and key); assert the serialized console output never contains the sentinel | app/api/__tests__/error-logging.test.ts, app/__tests__/action-error-logging.test.ts | console spy, mocks as above |
| 12 | Responses and return values unchanged; existing suite green | Full existing Jest suite passes; updated tests that spied on console.error now assert via the logger | existing suites | n/a |
| 13 | LOG_LEVEL documented | Not unit-testable; reviewer reads LOGGING.md | n/a | n/a |

## Notes
- Criterion 13 is a documentation check, recorded as an explicit gap by the reviewer.
- "Every catch in every file logs" is verified by a reviewer grep (`console.error|warn` remaining in app/ and lib/ server code) plus the representative tests above. Exhaustive per-catch unit tests are not required; this is an explicit coverage gap.
- Vercel runtime log ingestion cannot be tested locally; only the emitted line format is asserted.
- Tests mock Mongo and external APIs; no real services are hit.
