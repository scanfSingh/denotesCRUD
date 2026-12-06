# Proposal: growth

Day 5 of `specs/LAUNCH_PLAN.md`. Fully automatic mode: decisions are recorded in `design.md`, no questions asked.

## Problem Statement
Users have no way to see how their CV and topics measure up against a specific job, so the app does not help them decide what to study or which role to rehearse. The owner also cannot see where users drop off between sign-up, CV upload and their first interview. Finally, the launch needs one place that lists what production requires (env vars, flags, pending owner actions).

## Goals
- Job-description matching at `/job-match`: paste a JD, get role, level, required skills, matched skills, gaps and a short prep plan, in one AI call behind the existing limit and spend-cap guard.
- One-click "Add gaps as topics" and "Start a mock interview for this role" (prefills the existing setup form only).
- Server-side analytics funnel (sign-up, CV uploaded, first interview started, first interview completed, plus report card shared and daily practice answered) with an admin section showing counts and conversion for 7 and 30 days.
- `PRODUCTION_CHECKLIST.md` and an updated `specs/LAUNCH_PLAN.md`.

## Non-Goals
- Any change to the mock interview internals: `lib/interview/generator.ts` prompts, `app/interview-actions.ts` turn flow, the interview phase of `app/mock-interview/page.tsx`, `/api/interview/start`, `lib/interview/store.ts`, or the session data model. (Interview rounds and practice mode were reverted in PR #40 after production glitches.)
- Storing raw job descriptions, or any CV text, in the match result or in events.
- Third-party analytics, cookies, client-side tracking, or storing email/name/IP in events.
- Running the live production smoke check (the orchestrator does that after deploy).
- A history of past matches (only the latest summary per user).

## Acceptance Criteria
- [ ] `/job-match` is reachable only when signed in and `jobMatch.enabled` is on; with the flag off the page shows a "turned off" state and the nav and home links are absent.
- [ ] The JD textarea rejects text shorter than 200 or longer than 8000 characters (after trim) with a visible message and does not call the AI; the server action enforces the same bounds.
- [ ] Submitting a valid JD makes exactly one AI call, preceded by session check, flag check, input validation and `enforceAiUse(userId, "cv")` (daily limit, then spend-cap budget), in that order.
- [ ] Limit and budget errors return the standard `AI_LIMIT_REACHED` / `AI_BUDGET_REACHED` action results and are shown as friendly messages; no AI call is made.
- [ ] Malformed or partial AI output never crashes the page: the parser returns a clean error ("couldn't read that job description, try again") or a sanitised result with bounded lengths and counts.
- [ ] The result shows role, level, a "Matched skills" list, a "Gaps" list (JD skills missing from CV topics and topics, or present but weak in interview scores) and a short prep plan (at most 5 steps).
- [ ] "Add gaps as topics" creates one topic per gap (max 10) through the existing `createTopic` action, skipping titles the user already has, and reports how many were added.
- [ ] "Start a mock interview for this role" is a link to `/mock-interview?role=...&skills=...`; the setup form reads those params once on load and prefills Target role and Skills; invalid, empty or oversized values are ignored or truncated. Nothing in the interview phase changes.
- [ ] At most the extracted summary (role, level, skills, matched, gaps, plan, timestamp) is stored, one document per user, replaced on each run; the raw JD text is never persisted or logged.
- [ ] Signed-in home and navigation each link to `/job-match`, gated by the flag (and `interview.enabled` for the interview button only).
- [ ] Events `signup`, `cv_uploaded`, `report_card_shared`, `daily_practice_answered` are written server-side to a new `analyticsEvents` collection with `userId`, `name`, `createdAt` only, deduped per user (one document per userId+name, first occurrence wins).
- [ ] `interview_started` and `interview_completed` first-times are derived at read time from existing `interviewSessions` (earliest `createdAt` / `completedAt` per user), so interview code is untouched.
- [ ] Event writes are fire-and-forget: `trackEvent` never throws and never rejects, even if Mongo fails or the flag is off; with `analytics.enabled` off nothing is written.
- [ ] Events contain no PII: no email, name, IP, user agent, or free text; only `userId` (string) and a fixed event name.
- [ ] The admin overview shows a "Growth funnel" section with, for 7 and 30 days, counts per step (sign-up, CV uploaded, first interview started, first interview completed) and conversion % from the previous step and from sign-up, using cohort-of-period counts; the section follows the mono-safe rules (static scan test passes).
- [ ] With `analytics.enabled` off the admin section shows "Analytics is off" and no events are recorded.
- [ ] `PRODUCTION_CHECKLIST.md` lists required env var names (no values), feature flags with production defaults, and pending owner actions.
- [ ] `specs/LAUNCH_PLAN.md` marks Day 5 done and notes: "interview rounds/practice mode reverted 6 Dec after production glitches; to be re-landed after reproduction".
- [ ] All new UI has 44px minimum targets, labelled controls, `role="alert"`/`role="status"` messages, and uses mono-safe classes.

## Background
- AI calls go through `lib/jobReady/llm.ts` `generateJsonText` (Gemini then Groq, spend recorded) after `enforceAiUse` in `lib/aiLimits/guard.ts`. Features are `interview | cv | rag | audio`; `cv` is the CV-analysis bucket (20/day default).
- CV topics live in `topics` with `source:"cv"` and `cvKey`; `listCvTopicsForMatching` and `computeCvStats` in `lib/jobReady/readiness.ts` give per-topic average scores from `interviewAnswerScores`.
- `createTopic(formData)` in `app/actions.ts` is session-scoped and safe to reuse.
- `/mock-interview` already reads `?tab=` from `window.location` in a setup-phase effect; `role` and `skills` are plain `useState` strings in the setup form.
- The admin overview (`app/admin/page.tsx`) is a Server Component with cached loaders in `app/admin/data.ts`, guarded by `app/admin/layout.tsx`, and covered by a mono-safe static scan (`app/admin/__tests__/monoSafe.test.ts`).
- No analytics exists today. Sign-ups happen in `registerUser` (`app/actions.ts`) and the Google branch of the `signIn` callback (`lib/auth.ts`).
