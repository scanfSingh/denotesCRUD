# Tasks: launch-safety

## Implementation Checklist
- [x] Add `types/aiLimits.ts` with `AiFeature`, `AI_LIMIT_ERROR_CODE = "AI_LIMIT_REACHED"`, `AiLimitInfo`.
- [x] Add `lib/aiLimits/config.ts`: feature list, labels, defaults (interview 60, cv 20, rag 50, audio 30), `getAiLimit(feature)` reading `AI_LIMIT_<FEATURE>_PER_DAY` at call time with default fallback.
- [x] Add `lib/aiLimits/store.ts`: `ai_usage` collection, `incrementUsage` atomic upsert with `$inc` and `$setOnInsert expiresAt`, retry once on duplicate key, memoized `ensureAiUsageIndexes` (unique compound + TTL).
- [x] Add `lib/aiLimits/guard.ts`: `nextUtcMidnight`, `AiLimitError`, `aiLimitMessage`, `enforceAiLimit` (admin exempt via `isCurrentUserAdmin`, fail closed), `aiLimitResponse` (429 + `Retry-After`), `aiLimitActionResult`.
- [x] Add `lib/ai/gemini.ts` (`geminiUrl`, `geminiHeaders`, `redactSecret`).
- [x] Switch `lib/rag/generator.ts` Gemini call to the header; redact error text.
- [x] Switch `lib/jobReady/llm.ts` Gemini call to the header.
- [x] Switch `lib/interview/generator.ts` Gemini call to the header.
- [x] Switch `lib/interview/insightsGenerator.ts` Gemini call to the header.
- [x] Switch `lib/interview/revisionTipGenerator.ts` Gemini call to the header.
- [x] Grep `generativelanguage` and `key=` across `app/` and `lib/` and confirm no remaining keyed URL or key logging (also check `lib/logger.ts` callers).
- [x] Guard `app/api/interview/start/route.ts` (before `generateInterviewTurn`).
- [x] Guard `submitInterviewAnswer` and `endInterviewEarly` in `app/interview-actions.ts` (before `answerLastTurn` / LLM call).
- [x] Guard `generateMyLearningInsights` in `app/interview-actions.ts`.
- [x] Guard `generateMyLearningPlan` in `app/interview-learning-plan-actions.ts`.
- [x] Guard `getMyRevisionTip` in `app/interview-progress-actions.ts`.
- [x] Confirm `app/api/interview/resume/route.ts` makes no LLM call (no guard) and note it in the PR.
- [x] Guard `app/api/job-ready/cv/route.ts` (after `startUpload`, before `planCv`).
- [x] Guard `app/api/job-ready/cv/generate/route.ts` (before `planCv` / `runBatch`).
- [x] Guard `app/api/rag/chat/route.ts` (before `chat()`, return 429).
- [x] Guard `app/api/audio/process/route.ts` (OpenAI path only).
- [x] Guard `app/api/audio/transcribe/route.ts`.
- [x] Rewrite `app/api/audio/test/route.ts` (401 / 403 / booleans only / generic 500).
- [x] Update `app/audio-notes/page.tsx` (`ready`/`checks`, hide indicator on 401/403, show limit error on 429 from process).
- [x] Verify limit text is displayed by `lib/useRagChat.ts`, `app/components/home/useCvUpload.ts`, `app/mock-interview/page.tsx`; fix only if not.
- [x] Update `FEATURE_FLAGS.md` (`NEXT_PUBLIC_FF_INTERVIEW` must be true in production; AI limit env vars).
- [x] Update `QUICK_START.md` (production checklist and AI usage limits section).
- [x] Add `AI_LIMIT_*` names to the env list in `.claude/skills/denotes-project/SKILL.md`.
- [x] Write the tests listed in `test.md`; run `npx tsc --noEmit`, `npm test`, `npm run build`.

## Notes
- Order: types, lib (config, store, guard, gemini helper), Gemini call-site changes, guards in routes/actions, audio test route and page, docs.
- `lib/aiLimits/guard.ts` imports `isCurrentUserAdmin` from `@/app/actions`; tests must mock `@/app/actions` and `@/lib/mongodb`.
- UTC day key: `now.toISOString().slice(0, 10)`; reset text is always "00:00 UTC".
- Keep existing error behaviour otherwise; do not add logging of prompts, URLs, headers or keys.
- Do not set the Vercel env var; documentation only.
