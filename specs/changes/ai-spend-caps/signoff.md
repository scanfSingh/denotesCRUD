# Signoff: ai-spend-caps

Generated: 2026-12-04
Branch: feature/ai-spend-caps

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | all tasks ticked |
| 2 Spec conformance | pass | 4 reported deviations judged acceptable (see below) |
| 3 Acceptance criteria | pass | code and tests found; gaps recorded in test.md Notes |
| 4 Safety and hygiene | pass | no console, no secrets, env vars documented, LAUNCH_PLAN untouched |
| 5 Jest | pass | 219 suites, 2430 tests |
| 6 tsc and build | pass | both exit 0 |

## Deviations judged
- ai_spend self-indexing: accepted. Matches the existing convention (ai_usage, auth_rate_limits, invites); lib/db/indexes.ts comment updated.
- AiBudgetError rethrown in lib/jobReady/generation.ts: accepted and necessary. Without it planCv/runBatch catch blocks would turn it into plan_failed/failed and the route could not return 503. State stays re-plannable; inserted topics are skipped on retry.
- 503 handling in app/audio-notes/page.tsx: accepted. Needed so the basic-note fallback still shows the budget message.
- Reset message ("<provider> cap reset to its default."): accepted, wording not specified in design.

## Extra checks
- UIs show `error` on 503: lib/useRagChat.ts:80-81, app/components/home/useCvUpload.ts:70-71 and :116-117, app/mock-interview/page.tsx:338 (start) and :378/:425/:468 (actions). All branch on `!res.ok` or `!result.success`, not on 429.
- Blocked request makes no paid call: enforceAiUse runs before every paid call; each generator checks isProviderOverCap before fetch/SDK call.
- Metering never fails a request: recordTokenSpend and recordTranscriptionSpend wrap everything in try/catch (lib/ai/spend.ts).
- Refund: decrementUsage filters `count > 0`, no upsert, never throws (lib/aiLimits/store.ts); skipped for admins.

## Acceptance Criteria
All criteria in proposal.md satisfied; see lib/ai/*, lib/aiLimits/guard.ts, app/ai-spend-actions.ts, app/admin/*.

## Known issues
- Budget read failure fails open (design decision 5). Soft cap can overshoot by in-flight calls.
- Minor: if Gemini fails for a non-quota reason and Groq is over cap, the user sees the generic provider error, not the budget message.
- Visual meter, cross-instance cache expiry and concurrent overshoot are untested (recorded in test.md).
