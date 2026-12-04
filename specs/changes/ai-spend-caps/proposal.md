# Proposal: ai-spend-caps

## Problem Statement
Paid AI calls (OpenAI, Gemini, Groq) are only limited per user per day (Day 1, `lib/aiLimits`). Nothing bounds total money spent per month. OpenAI's own spending cap can only be set in their dashboard, and Gemini and Groq have no equivalent we control. The owner wants an app-level monthly budget per provider, configurable without a redeploy.

## Goals
- Meter the estimated USD cost of every paid AI call, per provider per UTC calendar month, in MongoDB.
- Enforce a monthly USD cap per provider (OpenAI, Gemini, Groq) before each paid call.
- Default caps come from env vars with conservative built-in fallbacks. An admin can override each cap in the admin console, with no redeploy.
- Gemini over cap falls back to Groq like a quota error. When every provider a feature needs is over cap, users get a friendly "paused for the month" error.
- Admin console gets an "AI spend" section (meter, cap source, edit/reset, request count, last month) and an Overview summary.
- Document env vars and behaviour.

## Non-Goals
- Exact billing. Figures are estimates; provider dashboards are authoritative.
- Per-user or per-feature spend breakdowns, alerts, or emails at thresholds.
- Metering Upstash Vector (embeddings and search), Resend, or any non-AI service.
- Changing the Day 1 per-user daily limits.
- An "unlimited" cap (a number is always required).
- Exempting admins (they are metered and blocked like everyone else).
- Any change to `specs/LAUNCH_PLAN.md`.

## Acceptance Criteria
- [ ] After a successful Gemini call, `ai_spend` has a doc for provider `gemini` and the current UTC month whose cost is incremented with `$inc` by tokens x price, using `usageMetadata.promptTokenCount` and `candidatesTokenCount` (plus `thoughtsTokenCount` as output). This holds for all five Gemini call sites (rag generator, jobReady/llm, interview generator, insightsGenerator, revisionTipGenerator).
- [ ] After a successful Groq call at the five Groq call sites, the same happens for provider `groq` using `usage.prompt_tokens` and `completion_tokens`.
- [ ] After a successful OpenAI call (audio/process chat completion, audio/transcribe transcription), spend is recorded for provider `openai`. Transcription is priced per minute for the model that actually succeeded (`gpt-4o-mini-transcribe` or the `whisper-1` fallback).
- [ ] When the API returns no usage, cost is estimated from text length (about 4 chars per token). For transcription, the duration is used if known, else bytes are converted to seconds (capped at the 300 s upload limit). The method used (`reported`, `estimated-text`, `duration`, `estimated-bytes`) is counted on the spend doc.
- [ ] A metering failure (Mongo down, bad usage shape) is logged and never changes the user-facing result of the request.
- [ ] Failed provider calls (non-2xx, thrown) record no spend.
- [ ] All prices are defined only in `lib/ai/pricing.ts`, with a "checked 2026-12-03, verify against provider pages" note. Each is overridable by env. Gemini Flash price is date-aware: $0.75/$3.75 per 1M tokens through 2026-12-31 (UTC) and $1.50/$7.50 from 2027-01-01.
- [ ] Groq price is chosen by the configured model (`openai/gpt-oss-120b` $0.15/$0.60, Llama 8B $0.05/$0.08, Llama 70B $0.59/$0.79). An unknown model uses the highest known rate.
- [ ] Cap resolution order is admin override, then env (`AI_BUDGET_OPENAI_USD`, `AI_BUDGET_GEMINI_USD`, `AI_BUDGET_GROQ_USD`), then built-in default (OpenAI 5, Gemini 20, Groq 5). Invalid env values fall back to the built-in default. `0` or `off` in env disables the provider.
- [ ] A cap of 0 means the provider is disabled: any paid call to it is blocked.
- [ ] When Gemini month-to-date spend is at or over its cap, Gemini is skipped as if it had returned a quota error, and Groq is used if it is under its cap (all five generators).
- [ ] When every provider a feature needs is at or over cap, routes return HTTP 503 with `{ error, code: "AI_BUDGET_REACHED" }` and server actions return `{ success: false, error, code: "AI_BUDGET_REACHED" }`. The message reads "AI features are paused for the rest of the month. Please try again after 1 <next month name>."
- [ ] Existing UI paths show the `error` text for the new response the same way they show the daily-limit message.
- [ ] Admins are not exempt from the budget check.
- [ ] Check order is auth, input validation, daily limit, budget check, paid call. A request blocked by the budget does not consume the user's daily quota (its counter increment is refunded).
- [ ] The admin console has an "AI spend" sidebar entry and `/admin/ai-spend` page showing, per provider: month-to-date spend vs cap as a meter, cap source (env default or admin override), a cap input with Save and "Reset to default" (Reset behind a ConfirmDialog), the request count, and last month's total.
- [ ] The page says figures are estimates and the provider dashboard is authoritative, and shows plain-text links: platform.openai.com/settings/organization/limits, aistudio.google.com, console.groq.com.
- [ ] Every new admin action checks `isCurrentUserAdmin()`, rejects non-finite numbers and values outside 0..10000, rejects unknown providers, and calls `revalidatePath("/admin", "layout")`.
- [ ] An admin override takes effect within about 60 s without a redeploy (immediately on the instance that wrote it).
- [ ] The admin Overview page shows a short AI spend summary card linking to `/admin/ai-spend`.
- [ ] `app/admin` still passes the static mono-safe scan (`monoSafe.test.ts`).
- [ ] QUICK_START.md, FEATURE_FLAGS.md and the project skill env list document the three env vars, the optional price overrides, the behaviour, and that admins are not exempt. `specs/LAUNCH_PLAN.md` is unchanged.

## Background
- Day 1 added `lib/aiLimits/{config,guard,response,store}.ts`: `enforceAiLimit(userId, feature)` runs after auth and validation, exempts admins, counts per user/feature/UTC day in `ai_usage`, and throws `AiLimitError` (routes map it to 429 `AI_LIMIT_REACHED`, actions to `{success:false,error,code}`). 14 call sites use it (see design.md).
- Gemini is called by raw `fetch` using `geminiUrl`/`geminiHeaders` from `lib/ai/gemini.ts` in five files. Groq goes through the `openai` SDK (base URL `api.groq.com/openai/v1`) in the same five files, as the fallback after a `GeminiQuotaError`. Both Groq and Gemini models come from `lib/rag/config.ts` (`gemini-3.6-flash` default via `RAG_GEMINI_MODEL`, `openai/gpt-oss-120b` default via `RAG_GROQ_MODEL`); the interview config reuses them.
- OpenAI is used in `app/api/audio/process/route.ts` (`gpt-4o-mini` chat completion, hard-coded) and via `lib/audio/transcribe.ts` (`gpt-4o-mini-transcribe`, fallback `whisper-1`) from `app/api/audio/transcribe/route.ts`.
- Feature-flag admin overrides (`lib/featureFlagOverrides.ts`) live in the `settings` collection and are not cached. The admin console (`app/admin`) has a sidebar, overview cards, ConfirmDialog, and a static scan test (`app/admin/__tests__/monoSafe.test.ts`) that also forbids logger calls inside `app/admin`.
