# Logging

Server-side errors are logged through `lib/logger.ts` as one structured JSON line per event.

## API

```ts
import { logger, logError, logWarn } from "@/lib/logger";

logError("action/createTopic", error, { userId });           // error level
logWarn("lib/rag/generator", err, { provider: "gemini" });   // handled fallback
logger.info("provider/smtp", "Email sent", { messageId });
```

Do not import the logger from client components or hooks.

## Output

Each entry is a single-line JSON string written with `console` only (never `process.stdout.write`, nothing buffered or async), so Vercel captures every line and assigns severity from the console method:

| Level | Console method |
| ----- | -------------- |
| error | `console.error` |
| warn | `console.warn` |
| info / debug | `console.log` |

```json
{"level":"error","timestamp":"2026-01-01T00:00:00.000Z","scope":"api/rag/chat","message":"...","status":503,"error":{"name":"Error","message":"...","stack":"..."},"context":{"userId":"..."}}
```

The logger has no imports and uses only `console`, `JSON` and `process.env`, so it works in both the Node and Edge runtimes. Currently the only Edge route is `app/opengraph-image.tsx`, which does not log.

## Scopes

`api/<route>` for route handlers, `action/<functionName>` for server actions, `lib/<module>` or `provider/<name>` for outbound calls (providers: `gemini`, `groq`, `upstash-vector`, `openai`, `smtp`).

## LOG_LEVEL

Server-only env var (never `NEXT_PUBLIC_`): `debug | info | warn | error | silent`. Default `info`; unrecognised values fall back to `info`. `silent` disables all output. Changing it needs a redeploy or restart of the environment variable only, not a rebuild of flags. This replaces a feature flag by design: logging is an internal, behaviour-neutral concern.

## Redaction

- Context keys such as password, token, secret, apiKey, authorization, cookie, session, body, content, text, transcription, message, prompt, resume, note, email are replaced with `[REDACTED]` at any depth.
- Error messages, stacks and strings are scrubbed for Bearer tokens, `sk-`/`gsk_`/`AIza` keys, MongoDB URI credentials, `token=`/`password=` pairs and email addresses, and truncated.
- Callers must still pass only IDs, counts, lengths, status codes and provider names. Redaction is a safety net.

## Finding logs in Vercel

1. Open the Vercel dashboard, then Project -> Logs (runtime logs).
2. Filter by level (Error / Warning / Info), by route or function, and by time range.
3. Search for a scope or id, for example `api/rag/chat`, `action/createTopic` or a `userId`, to find matching lines.

Vercel keeps runtime logs only for a limited time that depends on your plan. For longer retention or alerting, add a Vercel Log Drain (or Sentry) as a follow-up. Other follow-ups: request-id correlation, client error reporting.
