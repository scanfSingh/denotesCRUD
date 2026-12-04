# Test Plan: ai-spend-caps

All tests mock `@/lib/mongodb`, `@/lib/auth`, `@/app/actions` (`isCurrentUserAdmin`), `fetch` and the OpenAI SDK. No real services are hit. Use fake timers or an injected `now` for dates.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Gemini spend recorded via `$inc` | `recordTokenSpend` with `usageMetadata` (incl. thoughts tokens) calls `updateOne` with provider gemini, month key, `$inc` of the expected micro-USD, upsert true | lib/ai/__tests__/spend.test.ts | mongodb |
| 2 | Each of 5 Gemini sites records | Each generator, given a mocked 200 Gemini response with `usageMetadata`, triggers one spend record for gemini | lib/ai/__tests__/generators.spend.test.ts (parametrised over the 5) | fetch, spend module |
| 3 | Groq spend recorded at 5 sites | With Gemini unavailable, each generator's Groq path records groq spend from `usage.prompt_tokens/completion_tokens` | lib/ai/__tests__/generators.spend.test.ts | openai SDK, spend module |
| 4 | OpenAI chat and transcription recorded | process route records `gpt-4o-mini` spend from `completion.usage`; transcribe route records per-minute spend for the model that succeeded, including the `whisper-1` fallback | app/api/audio/__tests__/spend.test.ts, lib/audio/__tests__/transcribe.test.ts | openai SDK, spend module, auth |
| 5 | Estimation and method recorded | Missing usage gives ceil(chars/4) tokens and `methods.estimated-text`; transcription uses `duration` when given, else bytes/2000 capped at 300 s with `estimated-bytes` | lib/ai/__tests__/spend.test.ts | mongodb |
| 6 | Metering failure never breaks request | When `updateOne` rejects, recorders resolve and log; a route still returns its normal 200 body | lib/ai/__tests__/spend.test.ts, app/api/audio/__tests__/spend.test.ts | mongodb, logger |
| 7 | Failed calls record nothing | Non-2xx Gemini, thrown Groq/OpenAI calls produce no `updateOne` | lib/ai/__tests__/generators.spend.test.ts | fetch, openai SDK |
| 8 | Pricing in one file, date-aware | Gemini Flash returns 0.75/3.75 on 2026-12-31T23:59:59Z and 1.50/7.50 on 2027-01-01T00:00:00Z; env override replaces schedule; invalid env ignored | lib/ai/__tests__/pricing.test.ts | none |
| 9 | Groq model selection | gpt-oss-120b, 8B, 70B rates match; unknown model gets the highest rate; transcribe per-minute rates correct; `costMicroUsd` rounds up with min 1 | lib/ai/__tests__/pricing.test.ts | none |
| 10 | Cap resolution order | Override beats env beats default; unset env gives 5/20/5; invalid env falls back; `off` and `0` give cap 0; source label correct | lib/ai/__tests__/budget.test.ts | mongodb |
| 11 | Cap 0 disables provider | `isProviderOverCap` is true at cap 0 with zero spend | lib/ai/__tests__/budget.test.ts | mongodb |
| 12 | 60 s override cache | Second read within 60 s does not hit Mongo; after 61 s it does; `setCapOverride` invalidates; on read error the last cached value is used | lib/ai/__tests__/budget.test.ts | mongodb, fake timers |
| 13 | Gemini over cap falls back to Groq | In each of the 5 generators, Gemini over cap means no Gemini `fetch` and Groq is called; Groq over cap and Gemini fine uses Gemini | lib/ai/__tests__/generators.budget.test.ts | fetch, openai SDK, budget module |
| 14 | All providers over cap gives friendly error | `enforceAiBudget` throws `AiBudgetError` with code and message "AI features are paused for the rest of the month. Please try again after 1 January." (December, UTC); providers without keys are ignored | lib/ai/__tests__/budget.test.ts | mongodb |
| 15 | Routes 503, actions result shape | Each of the 6 routes returns 503 with `code: "AI_BUDGET_REACHED"` and `Retry-After`; each action returns `{success:false, error, code}` | app/api/__tests__/budget-routes.test.ts, app/__tests__/budget-actions.test.ts | auth, guard module |
| 16 | UI shows error text | Audio notes component renders the `error` string from a 503 (RTL `getByRole("alert")` or existing error element) | app/audio-notes/__tests__/budgetError.test.tsx | fetch |
| 17 | Admins not exempt | With `isCurrentUserAdmin` true and provider over cap, `enforceAiUse` still throws `AiBudgetError` | lib/aiLimits/__tests__/guard.test.ts | mongodb, app/actions |
| 18 | Check order and refund | Order of calls is limit then budget then paid call; validation failure makes neither call; on budget block the counter is decremented (`$inc -1`) and quota not consumed; refund failure is logged and the budget error still thrown | lib/aiLimits/__tests__/guard.test.ts, app/api/__tests__/budget-routes.test.ts | mongodb, app/actions |
| 19 | Admin page content | Renders a meter (`role="meter"`) with correct values per provider, source badge, request count, last month total, estimates note, three plain-text links | app/admin/__tests__/AiSpendClient.test.tsx | server actions |
| 20 | Save and Reset flows | Save calls `setAiBudgetCap` with a number and shows status; Reset opens ConfirmDialog, confirm calls `resetAiBudgetCap`, cancel does not; errors shown via `role="alert"`; Reset hidden when not overridden | app/admin/__tests__/AiSpendClient.test.tsx | server actions |
| 21 | Admin actions validation | Non-admin gets Unauthorized with no DB call; NaN, Infinity, -1, 10001, non-number, unknown provider rejected; 0 and 10000 accepted; `revalidatePath("/admin","layout")` called on success | app/__tests__/ai-spend-actions.test.ts | next/cache, mongodb, app/actions |
| 22 | Override effective without redeploy | After `setAiBudgetCap`, `getEffectiveCap` returns the override immediately on the same instance | lib/ai/__tests__/budget.test.ts | mongodb |
| 23 | Overview summary card | Overview renders the AI spend card with per-provider amounts and the link; shows "Status unavailable" when loading fails | app/admin/__tests__/overview.test.tsx | admin data module |
| 24 | Sidebar entry | Sidebar lists "AI spend" linking to `/admin/ai-spend` with `aria-current` on that path; still `role="navigation"` | app/admin/__tests__/AdminSidebar.test.tsx | next/navigation |
| 25 | Mono-safe scan still passes | Existing `monoSafe.test.ts` passes with the new files (no edit needed) | app/admin/__tests__/monoSafe.test.ts | none |
| 26 | Docs and LAUNCH_PLAN | QUICK_START.md, FEATURE_FLAGS.md and the skill mention all three env vars and "not exempt"; LLD lists `/admin/ai-spend`; `specs/LAUNCH_PLAN.md` has no diff (`git diff --quiet`, checked by the reviewer) | app/admin/__tests__/docs.test.ts | fs |

## Notes
- Criterion "Existing UI paths show error text" (16) is covered only for audio notes by unit test; the interview, CV and chat UIs share the Day 1 path already verified, and the reviewer should confirm by reading code.
- Whether the meter looks right (colour, layout, responsive) is visual and cannot be unit-tested; only attributes and text are asserted. Record as an explicit gap.
- Cross-instance 60 s cache expiry and concurrent overshoot of the cap cannot be reliably unit-tested beyond the single-process fake-timer case. Record as gaps.
- The accuracy of provider prices is not testable; the date-aware logic and the verify-against-provider note are.
- Existing tests that mock `enforceAiLimit` (routes and actions) must be updated to the new `enforceAiUse` entry point.
