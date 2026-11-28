# Proposal: api-error-logging

## Problem Statement
Server-side errors are logged inconsistently. About 136 ad-hoc `console.error/warn/log` calls exist, with free-form prefixes (`[api/rag/chat] Error:`, `"Error registering user:"`, bare `console.error(e)` at app/actions.ts:94). Several server paths log nothing:
- `app/api/interview/resume/route.ts` has no try/catch.
- `app/api/auth/[...nextauth]/route.ts` is a plain handler export with no error logging.
- `app/api/audio/test/route.ts` has a catch but no log.
- Some failures in app/api/audio/process/route.ts are silent or only `console.warn`.
- Outbound call failures (Upstash Vector in `lib/rag/vectorStore.ts`, `lib/rag/pipeline.ts`, `lib/interview/*Store.ts`) have no catch. They only surface through the caller's log, if any.

The logs are unstructured, so filtering Vercel runtime logs by route, user or status is hard. Some existing calls pass whole error objects, which risks leaking request or provider details.

## Goals
- Add a small dependency-free logger in `lib/` that writes one structured JSON line per event to stdout/stderr (Vercel runtime logs).
- Fields: `level`, `timestamp`, `scope` (route or action name), `message`, `error` (name, message, stack), `status` (HTTP status when known), and safe `context` (e.g. `userId`).
- Redact secrets and sensitive content by default (key-name based redaction, string scrubbing, truncation, no raw bodies or note contents).
- Apply it at every server error path: route handlers in `app/api/*`, all "use server" action files, and outbound calls to Gemini, Groq, Upstash Vector, OpenAI and SMTP.
- Leave user-facing behaviour unchanged (same responses, status codes, return values, thrown errors).

## Non-Goals
- No external or paid logging service (Sentry, Datadog, Axiom and similar) and no new npm dependency. Recorded as a follow-up: a Vercel Log Drain or Sentry if alerting or retention is needed.
- No client-side (browser) error logging; hooks like `lib/useRagChat.ts` and `lib/interview/useInterviewMedia.ts` are out of scope.
- No change to error messages shown to users, response shapes, or retry/fallback logic (e.g. the Gemini to Groq fallback).
- No request-access logging or metrics, and no tracing.
- No feature flag (see design.md for the reasoning).

## Acceptance Criteria
- [ ] `lib/logger.ts` exports `logger.error|warn|info` (and `logError(scope, err, ctx)`) that emit exactly one single-line JSON string per call, with `level`, `timestamp` (ISO 8601), `scope` and `message`. Error-level lines go to `console.error`, warn to `console.warn`, info to `console.log`.
- [ ] Given an `Error`, the log line contains `error.name`, `error.message` and `error.stack`. Non-Error throwables (string, object, undefined) are normalised without throwing.
- [ ] Context values under sensitive keys (password, token, secret, apiKey/api_key, authorization, cookie, email body, note/content/text/transcription/body/message and similar, case-insensitive, at any depth) are replaced with `"[REDACTED]"`. Long strings are truncated. Circular references do not throw.
- [ ] Secret-looking substrings in error messages and stacks (Bearer tokens, `sk-...`/`gsk_...`/`AIza...` style keys, `mongodb(+srv)://user:pass@` credentials, `password=`/`token=` query pairs) are masked.
- [ ] The logger never throws, even for bad input; a failure inside it is swallowed.
- [ ] `LOG_LEVEL` (server-only env var: `debug|info|warn|error|silent`, default `info`) controls output. At `silent` nothing is emitted. An unrecognised value falls back to `info`.
- [ ] Every route handler under `app/api/**/route.ts` logs through the logger on every error path and on every 4xx/5xx it returns from a caught failure. This includes routes that currently have no try/catch: `app/api/interview/resume/route.ts` is wrapped so it logs and returns the same 500 JSON shape a failed call would produce, and `app/api/auth/[...nextauth]/route.ts` logs handler failures and re-throws.
- [ ] Every `catch` in `app/actions.ts`, `app/interview-actions.ts`, `app/rag-actions.ts`, `app/feature-flags-actions.ts`, `app/interview-progress-actions.ts` and `app/interview-learning-plan-actions.ts` logs via the logger with the action name and `userId` when known. No raw `console.error` remains in those files.
- [ ] Outbound-call failures log the provider (`gemini`, `groq`, `upstash-vector`, `openai`, `smtp`) and operation: `lib/rag/generator.ts`, `lib/rag/loader.ts`, `lib/rag/ingest.ts`, `lib/rag/pipeline.ts`, `lib/interview/generator.ts`, `lib/interview/insightsGenerator.ts`, `lib/interview/revisionTipGenerator.ts`, `lib/email.ts`, `lib/auth.ts`, and the OpenAI call in `app/api/audio/process/route.ts`. Expected fallbacks (Gemini quota to Groq) log at `warn`, hard failures at `error`.
- [ ] No log call includes a request body, note or topic content, transcription text, resume text, prompt or LLM response text, password, token, API key, or email address. Only IDs, counts, lengths, status codes and provider names are passed as context.
- [ ] HTTP responses, status codes, return values and thrown errors of all touched handlers and actions are identical to before. Existing Jest tests still pass.
- [ ] `LOG_LEVEL` is documented (a new LOGGING.md at the repo root, with a pointer from QUICK_START.md or FEATURE_FLAGS.md), including a note on finding logs in Vercel runtime logs.

## Background
- Deployed on Vercel; stdout/stderr from route handlers and server actions appear in Vercel runtime logs. Structured JSON lines are searchable there.
- Current logging is `console.*` only. Counts per file: app/actions.ts about 67, the other action files 2 to 5 each, API routes 1 each in 7 routes (resume has none, nextauth has none), `lib/rag/*` about 8, `lib/interview/*` about 9, `lib/auth.ts` 2, `lib/email.ts` 2.
- Many actions follow `try { ... } catch (error) { console.error("Error X:", error); return/throw ... }`.
- Auth: `getCurrentUserId()` in app/actions.ts is the standard session lookup; routes use `auth()` from `lib/auth.ts`.
- Feature flags (`lib/featureFlags.ts`) use `NEXT_PUBLIC_FF_*` env vars, inlined at build time, and are mostly UI/nav gates.
