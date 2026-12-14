# Proposal: perf-daily-practice

## Problem Statement
The signed-in home now loads topics, subjects, tasks, shared topics, interview trend, job-ready and readiness in one `getHomeDashboard` call (perf-home-load). Two sections still fetch on their own after mount: the Daily practice card (`getTodayPractice`) and the Interview progress widget (`getMyInterviewProgress` + `getMyLearningPlan`). Next.js queues client-invoked server actions serially, so both wait behind the dashboard call and then behind each other. Inside `getTodayPractice` there is also avoidable latency: the streak read runs after the day read, the first-view path loads every full topic document just to read titles, and the latest-interview-role lookup has no supporting index.

## Goals
- The home page needs one server-action request for all its data, including Daily practice and Interview progress initial data.
- Keep per-section idle/ready/error isolation, flag gating, per-loader auth, and per-section retry/reload through the original actions.
- Remove safe waste in the daily practice loader (sequential queries, over-fetching, missing index).
- No user-visible change beyond speed.

## Non-Goals
- No LLM-generated questions (none exist today: `pickDailyQuestion` is deterministic and local). Nothing to remove.
- No change to scoring, streak rules, submit flow, reminders, copy, layout or styling.
- No change to `getTodayPractice`, `getMyInterviewProgress`, `getMyLearningPlan` signatures or behaviour; they stay exported and are still used for reload and non-home callers.
- No removal of the write-on-first-view (assigning the day's question) and no caching layer.
- Other home sections (JobMatchCard, GreetingRow, whats-new) are untouched.

## Acceptance Criteria
- [ ] On mount, a signed-in home with all flags on makes exactly one `getHomeDashboard` call; `getTodayPractice`, `getMyInterviewProgress` and `getMyLearningPlan` are not called from the client on mount.
- [ ] The Daily practice card shows the same question, streak, loading text and completed state as before, fed from the dashboard result; with `dailyPractice.enabled` off the card renders nothing and the request marks it idle (loader never runs).
- [ ] The Interview progress widget renders the same content (score, trend, revise chips, verdict, learning plan) from the dashboard result; progress and plan are gated by `interview.progressTracking` and `interview.learningPlan`, and the widget only loads when `interview.enabled` and `interview.homeProgress` are on.
- [ ] A failing daily-practice, progress or plan loader yields `error` for only that section; all other sections stay `ready`. The card hides on error/null (as today); the widget shows its existing error/partial-error messages.
- [ ] The widget's Retry button and the daily-practice reload re-fetch only that section through the original actions (`getMyInterviewProgress`/`getMyLearningPlan`, `getTodayPractice`).
- [ ] Submitting a daily answer still updates the card to the completed state (via `submitDailyPractice`).
- [ ] `getHomeDashboard` still enforces auth in every loader (a signed-out call returns empty/null data, never another user's) and a tampered request cannot enable a flag-disabled feature (static env flags are checked inside each loader).
- [ ] `getMyInterviewProgress` runs at most once per dashboard call even when both the stat/verdict trend and the widget need it.
- [ ] In `getTodayPractice`, the day lookup and the streak lookup run concurrently, and the first-view path reads only topic titles (not full topic documents) and only the latest session's role.
- [ ] `interviewSessions` has a `{ userId: 1, createdAt: -1 }` index in `APP_INDEXES`.
- [ ] `InterviewProgressWidget` and `DailyPracticeCard` still work standalone (no source props): they self-load as today.
- [ ] `npx tsc --noEmit`, `npm test`, and `npm run build` pass.

## Background
- `app/home-actions.ts` `getHomeDashboard(request)` runs loaders concurrently via `section()`, each returning `idle | ready | error`; types in `types/homeDashboard.ts`; `app/components/home/useHomeData.ts` fans the result into `Source<T>` objects with per-section `reload` using the original actions.
- `app/components/home/DailyPracticeCard.tsx` calls `getTodayPractice()` in an effect; returns null when the result is null or the call fails.
- `app/components/InterviewProgressWidget.tsx` runs `getMyInterviewProgress()` and `getMyLearningPlan()` in `Promise.allSettled` on mount, with its own loading/error/Retry UI. Both actions swallow server errors and return empty values, so section "error" mostly means transport failure.
- `getTodayPractice` (`app/daily-practice-actions.ts`): `getPracticeDay`; on miss, parallel `listCvTopicsForMatching`, `getTopics()` (full docs, titles only used), `latestRole` (`listInterviewSessions(userId,1)`, full session doc, no index on `interviewSessions`); then `assignPracticeDay` (upsert then findOne); then `toView` reads `getStreakDoc` sequentially. Question choice is deterministic and local; no LLM call.
- `getHomeDashboard` already calls `getMyInterviewProgress` for the `interview` (trend) section, so the widget would duplicate that work without sharing.
