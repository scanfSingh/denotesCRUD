# Signoff: reliability-basics

Generated: 2026-12-30T09:39:31Z
Branch: feature/reliability-basics (HEAD 5d78d39, base 5ef3e61)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All ticked, with code in the diff; 7.1 ticked after gates 5 and 6 |
| 2 Spec conformance | ✅ | Contracts match design.md. Small additions from review: see Known issues |
| 3 Acceptance criteria | ✅ | See below. No test file deleted, no test skipped |
| 4 Safety and hygiene | ✅ | No debug output, new dependency or environment variable. The health address is public by design |
| 5 Jest | ✅ | 409 suites, 5406 tests passed, run by the reviewer on this HEAD as two shards |
| 6 tsc and build | ✅ | Both exit 0, run by the reviewer on this HEAD |

## Acceptance Criteria
Test names are the short names in test.md.

- [x] 1a Answer limit: `app/interview-actions.ts:330`, `:375`; `interview-actions.limit`
- [x] 1b Refusal and counter: `app/mock-interview/MockInterviewApp.tsx:634`, `:1366`; `page.answer-limit`
- [x] 1c Longer saved answers: `app/interview-actions.ts:194`; `interview-actions.limit`, `page.answer-limit`
- [x] 1d Each phrase once: `app/components/AudioRecorder.tsx:116`, `:151`; `AudioRecorder`
- [x] 1e Transcript limit: `app/api/audio/process/route.ts:61`, `app/audio-notes/page.tsx:151`; `limits`, `page.too-long`
- [x] 1f Audio cost: `lib/ai/spend.ts:181`; `spend`
- [x] 1g Feature checks: `lib/featureGate.ts:16`, `app/api/interview/start/route.ts:58`, `app/api/rag/chat/route.ts:32`; `featureGate`, `start-gate`, `route-limit`
- [x] 1h Unreadable settings: `lib/featureGate.ts:19`; `featureGate`
- [x] 2a Time limits and backup: `lib/ai/deadline.ts:22`, `:39`; `generators.deadline`, `pipeline.deadline`, `api/audio/deadline`
- [x] 2b Callers and platform limit: `app/layout.tsx:101`, `app/admin/knowledge/page.tsx:4`; `ai-deadline-callers`, `max-duration`
- [x] 2c Vector search: `lib/rag/vectorStore.ts:66`; `vectorStore.timeout`
- [x] 2d CV topic steps: `lib/jobReady/generation.ts:99`; `generation`
- [x] 2e Honest messages: `lib/ai/messages.ts:21`; `start-failure`, `ai-deadline-callers`, `useRagChat.failure`, `resumeParser`
- [x] 2f Database connection: `lib/mongodb.ts:6`; `mongodb.options`, E2E 6; the lead timed a refused and a silent server with the real driver: 15.0 seconds each
- [x] 3a Error page: `app/components/ErrorContent.tsx:35`; `error-pages`
- [x] 3b Try again and fallback: `app/error.tsx:14`, `app/global-error.tsx:15`; `error-pages`, E2E 5
- [x] 3c Nothing technical shown or logged by the page: `app/components/ErrorContent.tsx:35`; `error-pages`
- [x] 4a Health replies: `app/api/health/route.ts:11`; `health/route`
- [x] 4b Answer within 8 seconds: `lib/health.ts:25`; `health/route`, E2E 6
- [x] 4c One shared check: `lib/health.ts:40`; `health/route`
- [x] 5a Checks on pull requests and main: `.github/workflows/ci.yml:4`; `workflows`, E2E 8
- [x] 5b Read-only, pinned, no secrets: `.github/workflows/ci.yml:8`, `uptime.yml:9`; `workflows`
- [x] 5c Scheduled health check: `.github/workflows/uptime.yml:6`, `:25`; `workflows`
- [x] 6a Timing test: `lib/privacy/__tests__/publicUser.test.ts:62`. The reviewer ran it 20 times with one busy process per core: 20 passed. The lead then swapped in a quadratic version temporarily: the test failed, and passed again once restored

## E2E evidence
Not run by the reviewer. The test engineer reported that items 1 to 8 of test.md passed on the production build in Chrome. After the review fixes, the lead repeated the main scenarios: chat failure and focus, backup answer at 30 seconds, whole-app fallback, long answers.

## Known issues
- Item 9 is open and belongs to the owner: speech on an Android phone, and both workflows on GitHub.
- Added in review, beyond design.md: words still being recognised survive a restart, recording stops when the microphone is refused, a new chat ignores earlier replies, the chat box keeps focus, and a clear text replaces library errors for unreadable CV files.
- Database calls around AI work are outside the 52-second limit, as the proposal states.
- A re-index that times out can leave a user's search index incomplete until the next edit or sync (design.md, Risks).
