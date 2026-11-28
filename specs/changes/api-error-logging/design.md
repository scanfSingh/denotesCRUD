# Design: api-error-logging

## Approach
Add `lib/logger.ts`, a zero-dependency module wrapping `console.*`. Each call builds one object `{ level, timestamp, scope, message, status?, error?, context? }`, passes it through `redact()` and emits `JSON.stringify(...)` as a single line. This keeps each event one line in Vercel runtime logs, where it can be searched by `scope`, `userId` or `status`. The logger is server-only (it uses no browser APIs, and nothing client-side imports it) and never throws.

Redaction has three layers. (1) Key-based: any context key matching a case-insensitive denylist regex (password, passwd, secret, token, api[-_]?key, authorization, cookie, session, credential, bearer, plus content keys: body, content, text, transcription, transcript, message, prompt, resume, html, note, summary, answer) becomes `"[REDACTED]"`, recursively with a depth limit and a circular guard. (2) Value scrubbing: error messages, stacks and string context values are scrubbed for Bearer tokens, `sk-`/`gsk_`/`AIza` style keys, `mongodb(+srv)://user:pass@` credentials, `key=`/`token=`/`password=` pairs and email addresses. (3) Truncation: strings are capped (about 500 chars, stack about 2000). Callers are also instructed to pass only IDs, counts, lengths and status codes. Redaction is a safety net, not a licence to pass content.

Call sites are converted mechanically. Each `console.error(msg, err)` in a catch becomes `logError("<scope>", err, { userId, ... })`. Existing control flow, return values and thrown errors are not touched. To make route coverage uniform, a small helper `withRouteLogging(scope, handler)` is optional. Simpler and lower-risk: keep each handler's own try/catch and add `logError` in it. Handlers with no try/catch (`interview/resume`, nextauth) get a minimal wrapper that logs and then returns the same shape as sibling routes (resume) or re-throws (nextauth) so behaviour is unchanged for existing success paths.

Scope naming: `api/<route>` for routes (e.g. `api/rag/chat`), `action/<fnName>` for server actions, `lib/<module>` or `provider/<name>` for outbound calls. Levels: `error` for failures that surface to a user or lose work, `warn` for handled fallbacks (Gemini to Groq, OpenAI to basic note, loader skipped URL), `info` reserved (the existing "Email sent successfully" line moves to `info` without the message id changing).

No feature flag. Project convention gates new user-facing features; this is an internal, server-only, behaviour-neutral operational concern. `NEXT_PUBLIC_FF_*` flags are inlined into the client bundle at build time and are mainly UI/nav gates, so they fit poorly here. Instead a server-only runtime env var `LOG_LEVEL` (default `info`, `silent` disables) acts as the kill switch and verbosity control without a rebuild. This is documented as a deliberate deviation from the convention.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/logger.ts | add | `logger`, `logError`, `redact`, `scrubString`, level filtering |
| lib/__tests__/logger.test.ts | add | Unit tests for the logger and redaction |
| app/api/auth/[...nextauth]/route.ts | modify | Wrap handlers; log and re-throw |
| app/api/auth/verify-email/route.ts | modify | Replace console.error |
| app/api/rag/chat/route.ts | modify | Replace console.error; add userId, status |
| app/api/rag/chat/reset/route.ts | modify | Add error logging |
| app/api/rag/ingest/route.ts | modify | Replace console.error; log 401/500 without the secret |
| app/api/rag/health/route.ts | modify | Replace console.error |
| app/api/audio/transcribe/route.ts | modify | Replace console.error; log each catch (7) |
| app/api/audio/process/route.ts | modify | Log OpenAI failures (warn, fallback), outer catch (error) |
| app/api/audio/test/route.ts | modify | Add logging in its catch |
| app/api/interview/start/route.ts | modify | Replace console.error |
| app/api/interview/resume/route.ts | modify | Add try/catch with logging; same 500 JSON shape as sibling routes |
| app/actions.ts | modify | About 67 console calls become logError with action name and userId. Scope naming per function |
| app/interview-actions.ts | modify | Same |
| app/rag-actions.ts | modify | Same |
| app/feature-flags-actions.ts | modify | Same |
| app/interview-progress-actions.ts | modify | Same |
| app/interview-learning-plan-actions.ts | modify | Same |
| lib/auth.ts | modify | Credentials authorize catches; never log the email or password |
| lib/email.ts | modify | SMTP failure logging; no recipient address, subject or body |
| lib/rag/generator.ts | modify | Gemini/Groq warn and error with provider and HTTP status |
| lib/rag/loader.ts | modify | Convert console.warn |
| lib/rag/ingest.ts | modify | Background re-index failure |
| lib/rag/pipeline.ts, lib/rag/vectorStore.ts | modify | Log Upstash failures at the boundary (log and re-throw) if not already caught by the caller |
| lib/interview/generator.ts, insightsGenerator.ts, revisionTipGenerator.ts | modify | Convert console calls |
| FEATURE_FLAGS.md or QUICK_START.md | modify | Pointer to LOGGING.md |
| LOGGING.md | add | Log format, scopes, `LOG_LEVEL`, redaction rules, Vercel usage, follow-ups |

All paths above were verified to exist except the files marked add. `app/api/rag/chat/reset/route.ts` and `lib/rag/pipeline.ts`, `lib/rag/vectorStore.ts` exist but have little or no catch handling today.

## Data Model
None. Logs go to stdout/stderr only; nothing is persisted in MongoDB.

## Server Actions / API
No new actions or routes. Existing ones keep their inputs and outputs unchanged.

| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `logError(scope, err, ctx?)` (lib/logger.ts) | n/a (internal) | scope string, unknown error, optional context object | void; emits one JSON line |
| `logger.error/warn/info(scope, message, ctx?)` | n/a (internal) | scope, message, context | void |

Log line shape: `{"level":"error","timestamp":"...","scope":"api/rag/chat","message":"...","status":500,"error":{"name":"","message":"","stack":""},"context":{"userId":"..."}}`.

## UI
None. No components or pages change.

## Feature Flag / Env
- No feature flag, with the reasoning above (server-only operational concern, behaviour-neutral, `LOG_LEVEL` is the kill switch).
- New env var: `LOG_LEVEL` (optional, server-only, default `info`). Documented in LOGGING.md. Never `NEXT_PUBLIC_`.
- Follow-ups (out of scope): Vercel Log Drain or Sentry for retention/alerting; request-id correlation; client error reporting.
