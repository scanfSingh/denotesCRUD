# Design: interview-rounds-reland

## Approach
Keep the PR #39 implementation (see `specs/changes/interview-rounds-practice-mode/design.md`) and patch the nine defects in place on `feature/interview-rounds-reland`. Server decisions about the feature flag move to the resolved DB-backed flags so the server and the page can never disagree; the default flips to OFF for a safe rollout. Retry gets guarded (time, status) at both action and store level. Generator parsing never surfaces raw model text. AudioRecorder gets a mounted ref and a hard teardown. UI gets focus management and small display fixes.

Decisions (recorded, self-approved):
- D1. Server flag source: `getFeatureFlags()` (DB + defaults), one call per request/action, read only for the roundsPractice decision. If the DB read throws, fall back to the static env flag (which now defaults OFF) so a DB hiccup cannot enable the feature. Flag-off sessions never touch the flag read for anything else.
- D2. Client fallback: when the start response lacks `round`/`mode`/`adaptive`, use DEFAULT_ROUND/DEFAULT_MODE/false (a server that ignored the settings is authoritative).
- D3. Retry cancel: "Back to feedback" in retry state clears `retrying`, keeps `practiceFb`; retry errors set the error and clear `retrying` (feedback panel shown again with the error above/within it).
- D4. Retry guard: action refuses if `doc.status !== "in_progress"` or `isInterviewTimeUp(doc)`, before `enforceAiUse`. The store writes are additionally conditional on `status: "in_progress"` (closes the race with auto-end between check and write). Store functions keep their signatures.
- D5. Safe question fallback: constant `SAFE_FALLBACK_QUESTION` ("Can you tell me about a project you're proud of?", the existing text). `extractQuestion(cleaned)`: regex `"question"\s*:\s*"((?:[^"\\]|\\.)*)"` then JSON-unescape; accepted only if non-empty after trim and <= 500 chars; else safe fallback. Applied for both parse-failure and missing-question paths. When the parsed object has `type` "question" but a non-string/empty `question`, use fallback (never `cleaned`). Feedback and `lastScore` are `null` in the fallback path.
- D6. Mic: on unmount set `mountedRef.current = false`, null `onend`/`onresult`/`onerror`, call `stop()` then `abort()` (each in try/catch), clear `recognitionRef`. The `onend` restart handlers (both the initial one and the re-bound one) check `mountedRef.current` and `isRecording` before `start()`.
- D7. Retry-as-best: `retryInterviewAnswer` already returns `bestScore`; the client compares it with the previous best and, if improved (retry score equals new best and > old best), replaces the last answered turn's `answer` in `turns` with the retry text.
- D8. "Best score so far" shown only when `attempts > 1` (client tracks `retryCount` on `practiceFb`, reset on each new answer and on start).
- D9. Rollout: default OFF via `=== "true"`. A DB flags doc seeded earlier (during PR #39's life in production) may hold `roundsPractice: true`; the checklist tells the owner to confirm/reset the value in /admin/flags before and after deploy. No code migration (we do not overwrite admin-set values).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/featureFlags.ts | modify | `interview.roundsPractice` default OFF: `process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE === "true"`. |
| app/api/interview/start/route.ts | modify | Resolve flag via `getFeatureFlags()` (D1); return `round`/`mode`/`adaptive` as stored. |
| app/interview-actions.ts | modify | `sessionSettings` takes the resolved flag boolean; each action resolves flags once; `retryInterviewAnswer` refuses on completed/time-up (D4). Only async functions exported. |
| lib/interview/store.ts | modify | `recordTurnFeedback`, `setTurnBest` add `status: "in_progress"` to the filter. |
| lib/interview/generator.ts | modify | `extractQuestion`, `SAFE_FALLBACK_QUESTION`; `parseResult` never returns `cleaned` as question (D5). |
| app/components/AudioRecorder.tsx | modify | mountedRef + teardown (D6). Allowed for this change. |
| app/mock-interview/page.tsx | modify | setSession fallback (D2), retry cancel/error (D3), best-answer replace (D7), focus (items 7), best-score gating (D8), history per-question best (item 9). |
| app/mock-interview/AnswerFeedbackPanel.tsx | modify | Heading `tabIndex={-1}` + ref/focus on mount; "Best score so far" only when `showBest`/attempts > 1; optional error prop; optional "Back to feedback" lives in page retry banner. |
| FEATURE_FLAGS.md, MOCK_INTERVIEW_SETUP.md | modify | Default OFF; env must be "true"; enable from /admin/flags; server uses the admin value. |
| PRODUCTION_CHECKLIST.md | modify | Replace revert note with re-land steps (owner enables via /admin/flags, verify, check stale DB value). |
| app/api/interview/__tests__/start.rounds.test.ts, app/__tests__/interview-actions.practice.test.ts, app/mock-interview/__tests__/page.practice.test.tsx, lib/interview/__tests__/generator.rounds.test.ts, lib/interview/__tests__/store.test.ts, app/components/__tests__/AudioRecorder.test.tsx, app/mock-interview/__tests__/AnswerFeedbackPanel.test.tsx, lib/__tests__/featureFlags*.test.ts (create if absent) | modify/create | See test.md. |

## Data Model
None (no new fields; the status filter is a query condition only).

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| POST /api/interview/start | yes (`auth()`) | unchanged | unchanged; flag now from `getFeatureFlags()` |
| submitInterviewAnswer | yes | unchanged | unchanged; practice behaviour only when resolved flag on |
| retryInterviewAnswer | yes | `sessionId`, `answer` | adds errors: "This interview already ended" (completed), "Time is up" (time-up); no AI call or write in those cases |

## UI
Practice retry state shows a "Back to feedback" button next to the retry hint. Retry errors render in the feedback panel region (role "alert" text) and the panel returns. Focus: textarea after Retry (ref + effect); feedback heading focused when the panel mounts for a new answer. Past-session detail lists "Best: N / 10" under practice turns that have `bestScore`. All existing client/server component choices unchanged.

## Feature Flag / Env
`interview.roundsPractice` default OFF; env `NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE` must be exactly `"true"` to default on. No new env vars. Admin toggle at /admin/flags remains the control (flagMeta already lists it).
