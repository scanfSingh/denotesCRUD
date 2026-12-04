# Design: ai-spend-caps

## Approach
Add three layers beside the Day 1 limits. (1) `lib/ai/pricing.ts` is the only place prices live. (2) `lib/ai/spend` records the estimated cost after each successful paid call into `ai_spend` (one doc per provider per UTC month, atomic `$inc`, never throws). (3) `lib/ai/budget` resolves caps (admin override, then env, then built-in default), reads month-to-date spend, and gates calls. Call sites record spend right where they already parse the provider response, because that is where usage data is available.

Gating happens at two levels. A preflight, `enforceAiUse(userId, feature)`, replaces `enforceAiLimit` at the 14 existing call sites. It runs the daily limit, then the budget check for the providers that feature needs, and on a budget block refunds the counter increment. Inside each of the five generators a cheap per-provider check decides whether Gemini or Groq may be used, so a Gemini-over-cap state behaves exactly like a Gemini quota error (fallback to Groq). If both are over cap mid-request (state changed after preflight) the generator throws `AiBudgetError`, which callers rethrow to the same handlers as `AiLimitError`.

### Decisions recorded (owner asked for sensible defaults without further questions)
1. **No "no cap".** A cap is always a finite number 0..10000. 0 (or env `off`) disables the provider entirely. To get an effectively huge cap, set 10000.
2. **Built-in defaults:** OpenAI $5, Gemini $20, Groq $5. Invalid or negative env values fall back to these (logged once).
3. **Override caching:** `lib/featureFlagOverrides.ts` does not cache (it reads Mongo every time), so there is no pattern to copy. Caps are read on every paid call, so they get an in-process 60 s cache. The writing instance invalidates its own cache immediately; other instances pick it up within 60 s. Cache failure mode: on a Mongo read error, use the last cached value, else env/built-in default (never fail open to "no cap").
4. **Spend read is uncached:** one indexed `findOne` per check. Simpler and exact; the cost is negligible next to the paid call. Concurrent requests can overshoot the cap by the cost of in-flight calls. Documented as acceptable (soft cap).
5. **Failure modes.** Metering errors are swallowed and logged (never break the request). The budget check, if the spend read fails, fails open with a logged warning, because the daily limit already fails closed on the same Mongo and a transient read error should not turn off the app. Recorded here so the reviewer can see it was a choice.
6. **Quota refund on budget block.** The required order is daily limit then budget. A request blocked by the budget made no paid call, so charging the user's daily quota would punish them for our cap. `enforceAiUse` therefore decrements the counter it just incremented (`$inc -1`, best-effort, logged on failure) before throwing. Admins have no counter, so nothing to refund.
7. **Admins are not exempt** from the budget (real money). The daily limit still exempts them. Documented in QUICK_START.md and FEATURE_FLAGS.md.
8. **Gemini `thoughtsTokenCount`** is billed as output, so it is added to `candidatesTokenCount`.
9. **Estimation:** text fallback is `ceil(chars / 4)` tokens for input and for output. Transcription: `durationSeconds` from the form if present (`duration`), else `bytes / 2000` seconds (assumes a 16 kbps stream, i.e. longer audio, so conservative), capped at `MAX_AUDIO_SECONDS` (`estimated-bytes`).
10. **Money storage:** integer micro-USD (`costMicroUsd`), rounded up per call with a minimum of 1, to avoid float drift in `$inc`. Displayed as USD.
11. **Which providers a feature needs:** interview, cv, rag need Gemini and/or Groq (whichever has an API key configured); the feature is blocked only if every configured one is over cap. audio needs OpenAI. A provider with no API key is ignored.
12. **audio/process** returns 503 `AI_BUDGET_REACHED` like transcribe (the spec says routes return 503). Existing fallback to a basic note on an OpenAI API error is unchanged.
13. **Unknown models:** Gemini unknown model uses the Flash rate; Groq unknown uses the highest known Groq rate; OpenAI chat unknown uses gpt-4o rates ($2.50/$10). Rates default to published prices; no extra multiplier. gpt-4o-mini is $0.15/$0.60 per 1M tokens (the model hard-coded in audio/process).
14. **Month boundary:** UTC. Month key `YYYY-MM`. Message uses the next month's English name, for example "1 January".

### Pricing (lib/ai/pricing.ts, comment: "checked 2026-12-03, verify against provider pages")
| Key | Match | Input / 1M | Output / 1M |
| --- | ----- | ---------- | ----------- |
| gemini-flash | model id contains `flash` | 0.75 until 2026-12-31 UTC, then 1.50 from 2027-01-01 | 3.75, then 7.50 |
| groq gpt-oss-120b | `openai/gpt-oss-120b` | 0.15 | 0.60 |
| groq llama 8B | id contains `8b` | 0.05 | 0.08 |
| groq llama 70B | id contains `70b` | 0.59 | 0.79 |
| openai gpt-4o-mini (chat) | `gpt-4o-mini` | 0.15 | 0.60 |
| openai gpt-4o (fallback for unknown chat) | other | 2.50 | 10.00 |
| gpt-4o-mini-transcribe | exact | 0.003 per minute | |
| whisper-1 | exact | 0.006 per minute | |

Env overrides (all optional, USD numbers; an invalid value is ignored): `AI_PRICE_GEMINI_FLASH_INPUT_PER_M`, `AI_PRICE_GEMINI_FLASH_OUTPUT_PER_M`, `AI_PRICE_GROQ_<KEY>_INPUT_PER_M` / `_OUTPUT_PER_M` (KEY = `GPT_OSS_120B`, `LLAMA_8B`, `LLAMA_70B`), `AI_PRICE_OPENAI_GPT_4O_MINI_INPUT_PER_M` / `_OUTPUT_PER_M`, `AI_PRICE_OPENAI_TRANSCRIBE_MINI_PER_MIN`, `AI_PRICE_OPENAI_WHISPER_PER_MIN`. An env override replaces the whole date schedule for that model. Lookup signature takes a `now: Date` for date-awareness.

Verified facts: Gemini default model `gemini-3.6-flash` (lib/rag/config.ts), Groq default `openai/gpt-oss-120b` (lib/rag/config.ts; interview config reuses both), OpenAI chat `gpt-4o-mini` (app/api/audio/process/route.ts), transcription `gpt-4o-mini-transcribe` with `whisper-1` fallback (lib/audio/transcribe.ts). The 8B and 70B Llama rows only apply if `RAG_GROQ_MODEL` is set to such a model.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| types/aiSpend.ts | add | `AiProvider`, `UsageMethod`, `AI_BUDGET_ERROR_CODE`, `AiSpendDoc`, `ProviderSpendSummary` |
| lib/ai/pricing.ts | add | price table, env overrides, date-aware `getTokenPrice`, `getTranscribePricePerMin`, `costMicroUsd` helpers |
| lib/ai/spend.ts | add | `recordTokenSpend`, `recordTranscriptionSpend`, text/byte estimators, `ai_spend` store (`$inc` upsert, unique index on provider+month), `getMonthSpend`, `getMonthSpendSummary` |
| lib/ai/budget.ts | add | built-in defaults, `getCapSource`, `getEffectiveCap` with 60 s cache, override store (`settings` doc `aiBudgets`), `setCapOverride`, `clearCapOverride`, `isProviderOverCap`, `getProviderAvailability`, `enforceAiBudget(feature)`, `AiBudgetError`, `aiBudgetMessage(now)` |
| lib/ai/budgetResponse.ts | add | 503 `NextResponse` helper (kept apart from budget.ts so server-action modules never load `next/server`, same as `lib/aiLimits/response.ts`) |
| lib/aiLimits/guard.ts | modify | add `enforceAiUse(userId, feature)` (limit, then budget, refund on block) and `aiBudgetActionResult`; add refund helper call |
| lib/aiLimits/store.ts | modify | add `decrementUsage` (best-effort refund) |
| lib/rag/generator.ts | modify | gate Gemini/Groq by availability; record spend from `usageMetadata` / `completion.usage` |
| lib/jobReady/llm.ts | modify | same |
| lib/interview/generator.ts | modify | same |
| lib/interview/insightsGenerator.ts | modify | same |
| lib/interview/revisionTipGenerator.ts | modify | same |
| lib/audio/transcribe.ts | modify | return `{ text, model }` so the model that succeeded is priced; accept duration/bytes |
| app/api/audio/transcribe/route.ts | modify | use `enforceAiUse`, record transcription spend (duration from form), map `AiBudgetError` to 503 |
| app/api/audio/process/route.ts | modify | use `enforceAiUse`, record chat spend from `completion.usage`, map `AiBudgetError` to 503 |
| app/api/rag/chat/route.ts | modify | `enforceAiUse`, catch `AiBudgetError` |
| app/api/job-ready/cv/route.ts | modify | same |
| app/api/job-ready/cv/generate/route.ts | modify | same (2 sites) |
| app/api/interview/start/route.ts | modify | same |
| app/interview-actions.ts | modify | same (3 sites), actions return `aiBudgetActionResult` |
| app/interview-progress-actions.ts | modify | same |
| app/interview-learning-plan-actions.ts | modify | same |
| app/ai-spend-actions.ts | add | admin server actions (see below) |
| app/admin/ai-spend/page.tsx | add | server page, error state like `flags/page.tsx` |
| app/admin/ai-spend/loading.tsx | add | optional skeleton, mirrors `users/loading.tsx` |
| app/admin/components/AiSpendClient.tsx | add | client component: meters, inputs, Save, Reset with ConfirmDialog |
| app/admin/components/AdminSidebar.tsx | modify | add "AI spend" item and icon |
| app/admin/data.ts | modify | add `getAiSpendDashboardCached` |
| app/admin/page.tsx | modify | add AI spend summary card |
| app/admin/__tests__/AdminSidebar.test.tsx | modify | expected link list gains "AI spend" |
| docs/LLD.md | modify | add `/admin/ai-spend` to the admin routes (checked by `docs.test.ts` pattern) |
| QUICK_START.md | modify | new "AI spend caps" section and env table; update "admins are exempt" wording |
| FEATURE_FLAGS.md | modify | add budget section next to "AI usage limits" |
| .claude/skills/denotes-project/SKILL.md | modify | add env vars to the env list, `lib/ai/*` to Layout |
| lib/db/indexes.ts | modify | register the `ai_spend` unique index (skill convention: indexes live here) |

## Data Model
**Collection `ai_spend`** (one doc per provider per UTC month):
```
{ _id, provider: "openai"|"gemini"|"groq", month: "2026-12",
  costMicroUsd: number, requests: number,
  inputTokens: number, outputTokens: number, audioSeconds: number,
  methods: { reported?: n, "estimated-text"?: n, duration?: n, "estimated-bytes"?: n },
  updatedAt: Date }
```
Updated with a single `updateOne({provider, month}, {$inc: {...}, $set: {updatedAt}}, {upsert: true})`. Unique index `{provider: 1, month: 1}`; a duplicate-key race on first upsert retries once (same pattern as `ai_usage`). No TTL: months are kept so last month is readable.

**Collection `settings`**, new doc `_id: "aiBudgets"`: `{ caps: { openai?: number, gemini?: number, groq?: number }, updatedAt }`. A missing key means "use env/default". Reset unsets the key (`$unset`).

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getAiSpendDashboard()` (app/ai-spend-actions.ts) | admin (`isCurrentUserAdmin`) | none | `{success:true, providers: [{provider, label, monthSpendUsd, cap, capSource: "override"\|"env"\|"default", requests, lastMonthUsd, billingUrl}], month}` or `{success:false,error}` |
| `setAiBudgetCap(provider, valueUsd)` | admin | provider in allowlist; finite number 0..10000 | `{success:true}` or `{success:false,error}`; `revalidatePath("/admin","layout")` |
| `resetAiBudgetCap(provider)` | admin | provider in allowlist | same |
| `/api/audio/transcribe`, `/api/audio/process`, `/api/rag/chat`, `/api/job-ready/cv`, `/api/job-ready/cv/generate`, `/api/interview/start` | session (unchanged) | unchanged | new 503 `{error, code:"AI_BUDGET_REACHED"}`, with `Retry-After` set to seconds until the next UTC month |
| Interview, progress, learning-plan actions | session (unchanged) | unchanged | new `{success:false, error, code:"AI_BUDGET_REACHED"}` |

Non-admin callers of the admin actions get `{success:false,error:"Unauthorized"}`. Logging in these actions uses `logError` (they live outside `app/admin`, so the static scan's no-logger rule is not hit).

## UI
- `/admin/ai-spend`: server page fetches the dashboard and renders `AiSpendClient` (client, needs state for inputs and dialog). Error branch copy mirrors `flags/page.tsx`.
- Per provider card: heading, `<div role="meter" aria-valuemin=0 aria-valuemax=cap aria-valuenow=spend aria-label>` with solid bar (`bg-indigo-700`, `bg-red-700` when at or over cap; no `rounded-full`, no gradients), "$X.XX of $Y.YY this month", source badge ("Env default" or "Admin override"), request count, last month total, labelled number input (`INPUT` from `ui.ts`) with Save (`BTN_PRIMARY`) and "Reset to default" (`BTN_OUTLINE`, opens `ConfirmDialog`, shown only when overridden). Help text: "0 turns this provider off." Result messages use `role="status"`/`role="alert"`.
- Footnote: "Figures are estimates from token usage. The provider dashboard is authoritative." plus plain-text links (anchor text is the URL, no styling beyond the existing `LINK` pattern): platform.openai.com/settings/organization/limits, aistudio.google.com, console.groq.com.
- Sidebar: new "AI spend" item (inline SVG in the existing `ICONS` map). The sidebar stays a div with `role="navigation"`.
- Overview: card "AI spend" with one line per provider (`$X of $Y`) or "Unavailable", and a link "Manage AI spend". Load failure shows "Status unavailable" like the knowledge card.
- All new files under `app/admin` obey the mono-safe scan: no `rounded-full`, `<nav>`, gradients, `text-slate-500/600`, `console.`, logger calls.
- User-facing UIs need no change: the error text path used for the daily limit is reused. Task list includes verifying AudioRecorder/audio notes show the `error` text on 503 (the 429 path was verified on Day 1).

## Feature Flag / Env
No feature flag: this is a safety control and must not be switchable off by `NEXT_PUBLIC_*`. New server-side env vars (document in QUICK_START.md, FEATURE_FLAGS.md and the skill env list; never hard-coded):
- `AI_BUDGET_OPENAI_USD` (default 5), `AI_BUDGET_GEMINI_USD` (default 20), `AI_BUDGET_GROQ_USD` (default 5). Accepts a number 0..10000 or `off` (same as 0). Set on Vercel as the default; the admin override wins.
- Optional price overrides `AI_PRICE_*` listed above.
