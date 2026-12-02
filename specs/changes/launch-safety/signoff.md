# Signoff: launch-safety

Generated: 2026-12-02T10:29:42Z
Branch: feature/launch-safety

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All tasks ticked |
| 2 Spec conformance | ✅ | Only deviation: `aiLimitResponse` lives in `lib/aiLimits/response.ts` instead of `guard.ts` (accepted; fixes the jsdom `Request is not defined` failure) |
| 3 Acceptance criteria | ✅ | Code and tests found for each criterion; docs criterion verified by reading (no unit test, per test.md Notes) |
| 4 Safety & hygiene | ✅ | Guards sit after auth; no secrets, no stray logs; env vars documented |
| 5 Jest | ✅ | 195 suites, 2203 tests passed |
| 6 tsc + build | ✅ | `tsc --noEmit` exit 0; `npm run build` succeeded |

## Acceptance Criteria
- [x] Defaults and env overrides — `lib/aiLimits/config.ts`
- [x] Atomic upsert counter with TTL — `lib/aiLimits/store.ts`
- [x] N pass, N+1 refused, new day resets — `lib/aiLimits/guard.ts` (`enforceAiLimit`)
- [x] Admins exempt, no counter docs — `lib/aiLimits/guard.ts`
- [x] Interview routes/actions guarded — `app/api/interview/start/route.ts:112`, `app/interview-actions.ts:84,161,301`, `app/interview-learning-plan-actions.ts:131`, `app/interview-progress-actions.ts:88`
- [x] CV routes guarded — `app/api/job-ready/cv/route.ts:111`, `app/api/job-ready/cv/generate/route.ts:47,57`
- [x] RAG chat guarded — `app/api/rag/chat/route.ts:36`
- [x] Audio guarded — `app/api/audio/process/route.ts:78`, `app/api/audio/transcribe/route.ts:47`
- [x] 429 shape and Retry-After — `lib/aiLimits/response.ts`; action result in `lib/aiLimits/guard.ts`
- [x] Friendly message surfaced in UIs — `aiLimitMessage`; tests in `lib/__tests__/useRagChat.limit.test.ts`, `useCvUpload.limit.test.tsx`, `app/audio-notes/__tests__/page.api-status.test.tsx`
- [x] Fail closed — store errors propagate from `enforceAiLimit`
- [x] Gemini key in header at all five call sites — `lib/ai/gemini.ts`; no `generativelanguage` URL with `key=` remains
- [x] Key not logged — `redactSecret`; `lib/ai/__tests__`
- [x] `/api/audio/test` 401/403/booleans — `app/api/audio/test/route.ts`
- [x] Audio notes page tolerant of 403 — `app/audio-notes/page.tsx`
- [x] Docs — `FEATURE_FLAGS.md:65-75`, `QUICK_START.md:105-118`, SKILL.md env list
- [x] Tests mock Mongo and external APIs

## Known issues
None. Mock-interview page copy display is not rendered in a unit test (gap allowed by test.md Notes).
