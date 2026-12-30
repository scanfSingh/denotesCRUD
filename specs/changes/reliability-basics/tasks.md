# Tasks: reliability-basics

Each part is one commit, in order. Start each task with its failing test (`test.md`). Whoever owns the code owns its tests.

**Parallel:** 1A, 1B, 3, 4, 5 and 6 share no files. 2A follows 1A, and 2B follows 1B and 2.1. B-tasks need the first A-task of their part for shared texts.

## Part 1: input and cost
### 1A backend-engineer
- [x] 1.1 Texts, limits and failure code (1a, 1b, 1e, 1g, 1h): `lib/interview/messages.ts`, `types/interview.ts`, `lib/audio/limits.ts`, `lib/ai/messages.ts`
- [x] 1.2 Answer limit (1a, 1c): `app/interview-actions.ts`
- [x] 1.3 Processing limit and audio cost (1e, 1f): `app/api/audio/process/route.ts`, `lib/ai/spend.ts`
- [x] 1.4 Feature gate (1g, 1h): `lib/featureGate.ts`, `app/api/interview/start/route.ts`, `app/api/rag/chat/route.ts`, `FEATURE_FLAGS.md`

### 1B frontend-engineer
- [x] 1.5 Answer box, counter and refusal (1a-1c): `app/mock-interview/MockInterviewApp.tsx`, `liveNotice.ts`
- [x] 1.6 Phrases once (1d): `app/components/AudioRecorder.tsx`
- [x] 1.7 Audio Notes message (1e): `app/audio-notes/page.tsx`

## Part 2: time limits
### 2A backend-engineer
- [x] 2.1 Deadline module and failure texts (2a, 2e): `lib/ai/deadline.ts`, `lib/ai/messages.ts`, `lib/interview/generator.ts`
- [x] 2.2 Generators (2a, 2b): `lib/rag/{generator,pipeline}.ts`, `lib/jobReady/llm.ts`, `lib/interview/{insightsGenerator,revisionTipGenerator}.ts`, `lib/dailyPractice/scorer.ts`, `lib/audio/transcribe.ts`
- [x] 2.3 CV steps (2d): `lib/jobReady/generation.ts`, `app/api/job-ready/cv/route.ts`, `app/api/job-ready/cv/generate/route.ts`
- [x] 2.4 Callers and messages (2a, 2b, 2e): routes `interview/start`, `rag/chat`, `audio/transcribe`, `audio/process`; `app/{interview,interview-learning-plan,interview-progress,daily-practice,job-match,rag}-actions.ts`
- [x] 2.5 `maxDuration` (2b): `app/layout.tsx`, `app/admin/knowledge/page.tsx`
- [x] 2.6 Vector search and database (2c, 2f): `lib/rag/vectorStore.ts`, `lib/mongodb.ts`
- [x] 2.7 Docs: `MOCK_INTERVIEW_SETUP.md`, `RAG_CHAT_SETUP.md`, `.claude/skills/denotes-project/SKILL.md`

### 2B frontend-engineer
- [x] 2.8 Notes chat: restore the question, lost replies, `role="alert"` (1g, 2e): `lib/useRagChat.ts`, `app/components/RagChatWidget.tsx`
- [x] 2.9 Setup error, `aria-disabled`, lost replies (1g, 2e): `MockInterviewApp.tsx`, `LearningPlanPanel.tsx`, `ProgressPanel.tsx`

## Part 3: error page (frontend-engineer)
- [ ] 3.1 (3a-3c): `app/error.tsx`, `app/global-error.tsx`, `app/components/ErrorContent.tsx`

## Part 4: health address (backend-engineer)
- [ ] 4.1 (4a-4c): `lib/health.ts`, `app/api/health/route.ts`, `PRODUCTION_CHECKLIST.md`

## Part 5: workflows (devops-engineer)
- [ ] 5.1 CI (5a, 5b): `.github/workflows/ci.yml`
- [ ] 5.2 Uptime (5b, 5c): `.github/workflows/uptime.yml`. Goes live after part 4
- [ ] 5.3 `app/__tests__/workflows.test.ts` covers both

## Part 6: timing tests (backend-engineer)
- [ ] 6.1 (6a): `lib/privacy/__tests__/publicUser.test.ts`
- [ ] 6.2 Longer waits: `app/mock-interview/__tests__/page.test.tsx`. No other part edits it

## Final check
- [ ] 7.1 Type check, tests, build, E2E list
