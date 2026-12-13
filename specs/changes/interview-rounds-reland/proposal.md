# Proposal: interview-rounds-reland

## Why re-land
The feature specified in `specs/changes/interview-rounds-practice-mode/` (rounds, practice mode, adaptive difficulty) shipped in PR #39. It was reverted by PR #40 on 6 Dec after the owner reported glitches in production (see the "reverted on 6 Dec" note in `PRODUCTION_CHECKLIST.md`). The exact glitch was never described. This branch (`feature/interview-rounds-reland`) re-applies the PR #39 code on current main (17dd82a, revert note kept in bde44a2). A code review of the re-applied code found nine defects, several of which plausibly explain "glitches". This change fixes all of them and ships the feature OFF by default, so merging changes nothing in production; the owner turns it on from /admin/flags and verifies. The original spec is left untouched; its behaviour still applies except where this spec says otherwise.

## Problem Statement
The re-applied feature has correctness, safety and accessibility defects: the client and server disagree on whether the feature is on, practice users can get stuck after a failed retry, retries can corrupt completed sessions, raw model JSON can be shown and spoken as a question, speech recognition can keep running after its UI is gone, and the chat/feedback UI shows stale or confusing data.

## Goals
- Fix defects 1-9 below, each with a task and tests.
- Ship `interview.roundsPractice` default OFF; with it off the mock interview behaves exactly as main today.
- Fix the AudioRecorder mic leak for every consumer (practice mode, daily-practice card, Type/Speak switching).

## Non-Goals
- Changing the original spec's behaviour otherwise (rounds, rubrics, adaptive thresholds, readiness exclusion, one-call-per-answer cost model).
- Regenerating the next question after a retry.
- Reproducing the owner's exact glitch (unknown); fixes target the defects found in review.
- Committing, pushing or opening PRs.

## Defects to fix
1. Client/server flag mismatch: page uses DB-backed flags, server uses static env flag, so the UI can show "Practice mode" while the server runs a Real session that counts to Job ready.
2. Retry trap: after "Retry this question" a failed retry strands the user (feedback panel and Next question hidden).
3. Retry after time-up / race with auto-end: `retryInterviewAnswer` ignores time-up; writes can land on a completed session.
4. Raw model text shown/spoken as the question when JSON parse fails or `question` is missing (can leak practice feedback or hidden real-mode `lastScore`).
5. Mic stays on after `AudioRecorder` unmounts (onend restarts recognition).
6. After a retry becomes the new best, chat still shows the first answer while the server stores the retry.
7. Focus management after Retry and when the feedback panel appears.
8. "Best score so far" shown before any retry.
9. History detail omits per-question best score for practice sessions.

## Acceptance Criteria
- [ ] 1a. `POST /api/interview/start` decides rounds/practice from `getFeatureFlags()` (`lib/featureFlagOverrides.ts`), not the static env flag: with the DB flag on and static env off it stores the posted round/mode/adaptive; with the DB flag off and static on it stores technical/real/non-adaptive.
- [ ] 1b. `submitInterviewAnswer`, `retryInterviewAnswer` and session-settings reads in `app/interview-actions.ts` use the resolved (DB + defaults) flag; a session stored as practice is handled as practice only when the resolved flag is on.
- [ ] 1c. If the start response omits `round`/`mode`/`adaptive`, the page sets session to technical / real / adaptive false (never the user's selection), so no "Practice mode" chip or feedback panel appears.
- [ ] 2a. While retrying, a "Back to feedback" button is visible and returns to the feedback panel (with "Next question") without any request.
- [ ] 2b. When a retry fails (AI limit, network error, "Nothing to retry"), the page returns to the feedback panel and shows the error message there; "Next question" remains available.
- [ ] 3a. `retryInterviewAnswer` returns an error (no AI call, no write) when the session is completed or `isInterviewTimeUp(doc)` is true.
- [ ] 3b. `recordTurnFeedback` and `setTurnBest` only update sessions whose `status` is `"in_progress"` (filter includes the status); a write against a completed session modifies nothing.
- [ ] 4. When the model reply is not valid JSON or has no `question` string, the question is extracted from a `"question"` field if one is recoverable; otherwise it is a fixed safe fallback question. Raw model text (including feedback JSON or `lastScore`) never becomes the question, in `generateInterviewTurn` for any mode.
- [ ] 5a. After `AudioRecorder` unmounts while recording, recognition's `onend`/`onresult`/`onerror` are nulled before `stop()` and `abort()` is called, and `start()` is never called again after unmount.
- [ ] 5b. Switching the daily-practice card or interview to Type mode mid-recording leaves no running recognition (covered by 5a at the component level).
- [ ] 6. When a retry's score beats the previous best, the last answered turn's answer in the chat shows the retry text; when it does not, the first answer is kept.
- [ ] 7a. After "Retry this question" the answer textarea has focus.
- [ ] 7b. When the feedback panel appears, focus moves to its "Feedback on this answer" heading (heading is programmatically focusable, `tabIndex={-1}`).
- [ ] 8. "Best score so far" is not shown until at least one retry has occurred for the question; the note "Your best attempt is the one that counts." stays.
- [ ] 9. History detail for a practice session shows each question's best score (e.g. "Best: 7 / 10") when `turns[].bestScore` exists; nothing for real sessions or turns without it.
- [ ] 10. `interview.roundsPractice` defaults OFF: with `NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE` unset or any value other than `"true"` it is false; `"true"` turns it on. FEATURE_FLAGS.md and PRODUCTION_CHECKLIST.md say so and tell the owner to enable it from /admin/flags.
- [ ] 11. With the flag off, the mock interview (setup, start API, actions, history) behaves exactly as main; all pre-existing tests still pass unmodified in intent (only the flag default fixtures change where they assumed default-on).

## Background
- Page (`app/mock-interview/page.tsx`) gets flags via the FeatureFlagsProvider (DB-backed, admin toggle) and computes `roundsOn`; it calls `retryInterviewAnswer`/`submitInterviewAnswer`.
- `app/api/interview/start/route.ts` line ~77 and `app/interview-actions.ts` (`sessionSettings` ~line 92, lines ~155, ~320) read static `featureFlags.interview.roundsPractice`.
- `lib/featureFlagOverrides.ts` `getFeatureFlags()` returns DB flags merged with env defaults (seeds the doc on first read). A seeded DB doc created while the flag defaulted ON may already hold `roundsPractice: true`; the owner must check /admin/flags.
- `lib/interview/generator.ts` `parseResult` (~line 212-240) uses `cleaned` as the question on parse failure or missing `question`.
- `lib/interview/store.ts` `recordTurnFeedback`/`setTurnBest` filter only by `_id`.
- `app/components/AudioRecorder.tsx` unmount cleanup (~line 145) only calls `stop()` while the re-bound `onend` (~line 156) restarts when `isRecording`.
