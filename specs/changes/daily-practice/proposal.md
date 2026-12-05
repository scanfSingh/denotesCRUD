# Proposal: daily-practice

## Problem Statement
Users practise interview answers only when they remember to open Mock Interview. There is no habit loop: nothing asks for a small daily effort, shows progress over days, or nudges a user who has drifted away. Day 4 of `specs/LAUNCH_PLAN.md` adds a one-question daily practice with streaks and an opt-out reminder email sent by a Vercel cron job.

## Goals
- One practice question per user per IST day (Asia/Kolkata), chosen deterministically from the user's own topics, shown as a compact card on the signed-in home with an answer box, AI score and feedback.
- Current streak and best streak of consecutive IST days with a completed answer.
- An evening reminder email for users who have not practised today, with a spam-safe eligibility rule, a per-user daily dedupe and a global per-run cap.
- One-click unsubscribe (signed link, no login) plus a List-Unsubscribe header, and an opt-out toggle on the Profile page.
- Every AI scoring call goes through the existing guard (`enforceAiUse`: daily limit, then budget).

## Non-Goals
- No push notifications, no SMS, no weekly digest.
- No leaderboard, no sharing of streaks, no streak freezes or backfilling of missed days.
- No LLM-generated questions (questions come from a static template bank; only scoring uses AI).
- No change to Mock Interview sessions or the `interviewAnswerScores` collection (daily answers are stored separately and do not feed the Job ready verdict).
- Does not send real emails until the owner sets `RESEND_API_KEY` (route reports and no-ops).

## Acceptance Criteria
- [ ] The signed-in home shows a "Daily practice" card with today's question, a text answer box, and the current and best streak, when `dailyPractice.enabled` is on; it is absent when the flag is off.
- [ ] The same user gets the same question for the same IST day (reloads and a second device show the same question); the question changes on the next IST day (day boundary is 00:00 Asia/Kolkata, not UTC).
- [ ] The question topic comes from the user's CV topics, else their own topics, else a general pool for their role (latest interview role, else "Software Engineer").
- [ ] Submitting an answer (20 to 2000 characters) shows a score out of 10 plus short feedback, and the card switches to a completed state showing today's result.
- [ ] Submitting a second time on the same IST day returns the stored result, makes no AI call, and does not change the streak.
- [ ] Scoring calls `enforceAiUse(userId, "interview")` before the AI call; hitting the daily limit or the budget cap shows the friendly existing message and does not complete the day.
- [ ] Streak rules: answering on consecutive IST days increments the current streak; missing a whole IST day resets the current streak to 1 on the next answer; the best streak never decreases; a displayed current streak is 0 when the last answer was before yesterday (IST).
- [ ] `GET /api/cron/practice-reminders` returns 401 without `Authorization: Bearer <CRON_SECRET>`, with a wrong secret, or when `CRON_SECRET` is unset.
- [ ] With a valid secret and the reminders flag off, the route sends nothing and reports `skipped: "flag-off"`; with email not configured it sends nothing and reports `skipped: "email-not-configured"`.
- [ ] A reminder is sent only to users with a verified email, not opted out, who have not completed today's practice (IST), last practised 1 to 14 IST days ago, and have received fewer than 3 reminders in the last 7 days.
- [ ] No user receives more than one reminder per IST day, even if the cron runs twice, and a run sends at most `DAILY_PRACTICE_REMINDER_CAP` emails (default 200), in batches.
- [ ] Each reminder contains a signed unsubscribe link and a `List-Unsubscribe` plus `List-Unsubscribe-Post` header.
- [ ] Opening a valid unsubscribe link (or POSTing to it) without being signed in opts the user out; an invalid, malformed or tampered token returns 400 and changes nothing.
- [ ] Profile has a "Daily practice reminders" toggle (default on) with a 44px minimum target and an accessible name; turning it off stops reminders.
- [ ] Logs and API responses contain no email addresses and no secrets; the cron response contains only counts and a skip reason.
- [ ] New indexes are declared in `lib/db/indexes.ts`.
- [ ] `specs/LAUNCH_PLAN.md` shows Day 4 as done and lists the Owner action to set `CRON_SECRET` in Vercel (Resend still needed for emails to send).

## Background
- There is no single-answer scorer. The existing scoring path is `generateInterviewTurn(input, true)` in `lib/interview/generator.ts`, which returns `feedback` with an overall `score` (1-10), `summary`, `improvements` and optional `answerScores`. Daily practice reuses it with a one-turn transcript.
- `lib/aiLimits/guard.ts` exposes `enforceAiUse(userId, feature)` (daily limit then monthly budget; admins exempt). The feature key `"interview"` is reused so no limits config changes are needed.
- CV topics come from `listCvTopics` in `lib/jobReady/cvTopicStore.ts` (`topics` documents with `source: "cv"`). The latest interview role is on `interviewSessions` (`lib/interview/store.ts`).
- `lib/email.ts` sends via Resend (fetch) or Gmail SMTP; `isEmailConfigured()` exists; `EmailOptions` has no custom headers yet.
- Hot-path indexes live in `lib/db/indexes.ts` (`APP_INDEXES`). Home is `app/components/home/SignedInHome.tsx`; Profile is the client page `app/profile/page.tsx`. No `middleware.ts` exists, so `/api/cron/*` is not auth-gated by middleware.
- No `vercel.json` exists yet.
