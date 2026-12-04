# Tasks: ai-spend-caps

## Implementation Checklist
### Types
- [x] Create `types/aiSpend.ts`: `AiProvider`, `UsageMethod`, `AI_BUDGET_ERROR_CODE = "AI_BUDGET_REACHED"`, `AiSpendDoc`, `ProviderSpendSummary`.

### Lib / data layer
- [x] Create `lib/ai/pricing.ts`: price table with "checked 2026-12-03, verify against provider pages" comment, env overrides, date-aware Gemini Flash schedule, Groq model matching with highest-rate fallback, OpenAI chat and per-minute transcription rates, `costMicroUsd` rounding (ceil, minimum 1).
- [x] Create `lib/ai/spend.ts` store: `ai_spend` collection accessor, `ensure` unique index (also register in `lib/db/indexes.ts`), atomic `$inc` upsert with one duplicate-key retry, `getMonthSpend`, `getMonthSpendSummary` (current and previous month).
- [x] Add estimators and recorders in `lib/ai/spend.ts`: `estimateTokens(text)` (ceil chars/4), `recordTokenSpend({provider, model, usage?, inputText, outputText})`, `recordTranscriptionSpend({model, durationSeconds?, bytes})`. Both swallow and log all errors. Gemini output tokens include `thoughtsTokenCount`.
- [x] Create `lib/ai/budget.ts` caps: built-in defaults, env parsing (`off`, invalid fallback), override doc in `settings` (`aiBudgets`), 60 s in-process cache with write-through invalidation and last-good fallback on read error, `getEffectiveCap` returning `{cap, source}`.
- [x] Add gating in `lib/ai/budget.ts`: `isProviderOverCap`, `getProviderAvailability` (ignores providers without API keys), `AiBudgetError`, `aiBudgetMessage(now)` ("1 <next month name>", UTC), `enforceAiBudget(feature)`.
- [x] Create `lib/ai/budgetResponse.ts`: 503 JSON with `code` and `Retry-After`.
- [x] Add `decrementUsage` to `lib/aiLimits/store.ts` (floor at 0, best-effort).
- [x] Add `enforceAiUse` and `aiBudgetActionResult` to `lib/aiLimits/guard.ts` (limit, then budget, refund on `AiBudgetError`, rethrow).

### Call sites: metering and gating
- [x] `lib/rag/generator.ts`: skip Gemini when over cap (as quota error), skip Groq when over cap, throw `AiBudgetError` if both blocked; record spend for both providers.
- [x] `lib/jobReady/llm.ts`: same.
- [x] `lib/interview/generator.ts`: same.
- [x] `lib/interview/insightsGenerator.ts`: same.
- [x] `lib/interview/revisionTipGenerator.ts`: same.
- [x] `lib/audio/transcribe.ts`: return `{ text, model }`; update its callers and existing tests.
- [x] `app/api/audio/transcribe/route.ts`: `enforceAiUse`, record transcription spend (form `durationSeconds` else bytes), 503 on `AiBudgetError`.
- [x] `app/api/audio/process/route.ts`: `enforceAiUse`, record `gpt-4o-mini` spend from `completion.usage`, 503 on `AiBudgetError` (do not let the inner OpenAI catch swallow it).
- [x] Replace `enforceAiLimit` with `enforceAiUse` and handle `AiBudgetError` next to `AiLimitError` in: `app/api/rag/chat/route.ts`, `app/api/job-ready/cv/route.ts`, `app/api/job-ready/cv/generate/route.ts` (2 sites), `app/api/interview/start/route.ts`.
- [x] Same for actions: `app/interview-actions.ts` (3 sites), `app/interview-progress-actions.ts`, `app/interview-learning-plan-actions.ts`.
- [x] Audit every try/catch around generator calls (interview, insights, revision tips, learning plan, rag chat) so `AiBudgetError` is rethrown and not turned into a generic error or swallowed.

### Server actions
- [x] Create `app/ai-spend-actions.ts`: `getAiSpendDashboard`, `setAiBudgetCap`, `resetAiBudgetCap`; admin check, provider allowlist, finite 0..10000 validation, `revalidatePath("/admin", "layout")`, `logError` on failure.

### Components and pages
- [x] Create `app/admin/components/AiSpendClient.tsx` (meter, source badge, input, Save, Reset with ConfirmDialog, estimates note, plain-text provider links).
- [x] Add `getAiSpendDashboardCached` to `app/admin/data.ts`.
- [x] Create `app/admin/ai-spend/page.tsx` (and `loading.tsx`).
- [x] Add "AI spend" item and icon to `app/admin/components/AdminSidebar.tsx`.
- [x] Add AI spend summary card to `app/admin/page.tsx`.
- [x] Verify the audio notes UI shows the response `error` text for a 503 from transcribe and process; fix only if it does not.

### Docs
- [x] QUICK_START.md: env vars, defaults, `off`/0 meaning, behaviour, admins not exempt, soft-cap overshoot, estimates; fix the "admins are exempt from AI limits" line to say daily limits only.
- [x] FEATURE_FLAGS.md: budget section next to "AI usage limits" including price override env vars.
- [x] `.claude/skills/denotes-project/SKILL.md`: env list and `lib/ai/*` layout entry.
- [x] `docs/LLD.md`: add `/admin/ai-spend`.
- [x] Leave `specs/LAUNCH_PLAN.md` untouched.

## Notes
- Order matters: types, pricing, spend, budget, guard, then call sites, then admin actions and UI, then docs.
- Metering must `await` (serverless can freeze after the response) but never throw.
- Do not log provider response bodies or keys in new code. Do not use `logError` or `console.` under `app/admin`.
- Run `npx tsc --noEmit`, the full Jest suite and `npm run build`.
- Existing tests that mock `@/lib/aiLimits/guard` or `enforceAiLimit` will need updating to `enforceAiUse`.
