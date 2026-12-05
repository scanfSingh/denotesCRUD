# Design: daily-practice

## Approach
Pure logic in `lib/dailyPractice/` (IST day keys, streak math, deterministic question pick, eligibility, unsubscribe tokens) with a thin Mongo store, server actions for the home card and Profile toggle, and one cron route. Question text comes from a static template bank, so only scoring spends AI money, and that goes through `enforceAiUse(userId, "interview")`. Scoring reuses `generateInterviewTurn` with a single answered turn and `isFinal = true` (the existing answer-scoring path); it needs no resume text.

A day's question is persisted on first view (upsert `$setOnInsert` on unique `(userId, day)`), so it cannot change mid-day if the user adds topics. Completion is an atomic transition `assigned -> completed` (`findOneAndUpdate` filter `status: "assigned"`); only the call that wins the transition updates the streak, which makes same-day repeats and double-clicks safe and AI-free.

The cron route is `GET` (Vercel cron convention), authenticates with a constant-time compare of `Authorization: Bearer ${CRON_SECRET}`, then checks the flag and email configuration, selects eligible users, claims a per-user per-day reminder row (unique index) before sending, and sends in batches of 10 until the cap.

### Decisions (owner chose automatic mode)
- **IST day key**: `YYYY-MM-DD` of `now + 5h30m` (IST has no DST). Same helper everywhere.
- **Question pick**: pool = CV topic titles, else the user's own topic titles, else a role pool; titles are de-duplicated and sorted; index = first 4 bytes of `sha256(userId:day)` mod pool size; template index from the next 4 bytes. Role pool: a small static map of general topics for the role (fallback "Software Engineer": data structures, REST APIs, databases, testing, system design, git).
- **Completion**: any scored answer counts (no pass mark); a failed AI call (non-limit) leaves the day unanswered so the user can retry. The daily AI limit is consumed per attempt by the existing guard.
- **Answer limits**: 20 to 2000 characters, trimmed, stored in `dailyPractice`.
- **Reminder eligibility rule (anti-spam)**: verified email (`emailVerified === true`), not opted out (absent field means opted in), no completed answer today, `lastDay` within the last 14 IST days (so never-practised users are never emailed, and lapsed users stop being emailed 14 days after their last answer), and fewer than 3 reminders in the previous 7 days. A user with a streak worth saving always has `lastDay` = yesterday, so is covered by the 14-day rule.
- **Schedule**: `30 13 * * *` UTC = 19:00 IST.
- **Unsubscribe**: GET opts out immediately (low harm, reversible in Profile) and shows a plain confirmation page; POST (RFC 8058 one-click) does the same. Tokens do not expire, so old emails keep working.
- **Reminder cap**: `DAILY_PRACTICE_REMINDER_CAP` env, default 200, clamped to 1..1000. Candidates are processed most recent `lastDay` first.
- **AI feature key**: reuses `"interview"` counters/limits and spend metering; daily practice does not require `interview.enabled` (the page flag), only its own flag, because it does not use the Mock Interview UI.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `types/dailyPractice.ts` | add | `DailyPracticeView`, `StreakView`, action result types |
| `lib/dailyPractice/istDay.ts` | add | `istDayKey(date)`, `addIstDays(key, n)`, `diffIstDays(a, b)` |
| `lib/dailyPractice/streak.ts` | add | pure `nextStreak(prev, day)`, `displayStreak(prev, today)` |
| `lib/dailyPractice/questions.ts` | add | template bank, role pool, `pickDailyQuestion({userId, day, topics, role})` |
| `lib/dailyPractice/store.ts` | add | Mongo access: assign/get/complete day, streak doc, prefs, reminder claims |
| `lib/dailyPractice/scorer.ts` | add | wraps `generateInterviewTurn` for one Q/A; returns `{score, feedback}` |
| `lib/dailyPractice/eligibility.ts` | add | pure `isReminderEligible(...)` + constants (14 days, 3 per 7 days) |
| `lib/dailyPractice/reminders.ts` | add | `runPracticeReminders(now)` orchestration (select, claim, batch send, cap) |
| `lib/dailyPractice/unsubscribeToken.ts` | add | HMAC sign/verify (`getConfiguredAuthSecret`, no dev fallback) |
| `lib/dailyPractice/reminderEmail.ts` | add | subject/html/text builder (no recipient address in body) |
| `lib/email.ts` | modify | add optional `headers` to `EmailOptions`; pass through to Resend body and nodemailer; add `sendPracticeReminderEmail` |
| `lib/db/indexes.ts` | modify | new indexes (see Data Model) |
| `lib/featureFlags.ts` | modify | `dailyPractice` group |
| `app/daily-practice-actions.ts` | add | `getTodayPractice`, `submitDailyPractice`, `getPracticeReminderPref`, `setPracticeReminderPref` |
| `app/api/cron/practice-reminders/route.ts` | add | cron entry (GET) |
| `app/api/practice/unsubscribe/route.ts` | add | GET + POST, no login |
| `app/components/home/DailyPracticeCard.tsx` | add | client card |
| `app/components/home/SignedInHome.tsx` | modify | render card behind the flag |
| `app/profile/PracticeReminderToggle.tsx` | add | client toggle |
| `app/profile/page.tsx` | modify | render toggle (flag-gated) |
| `vercel.json` | add | `crons` entry |
| `FEATURE_FLAGS.md`, `EMAIL_SETUP.md` | modify | flags, `CRON_SECRET`, `DAILY_PRACTICE_REMINDER_CAP`, cron notes |
| `specs/LAUNCH_PLAN.md` | modify | Day 4 done; Owner action |

All file paths under "modify" were verified to exist; "add" paths are new.

## Data Model
- `dailyPractice` (one per user per IST day): `{ userId: ObjectId, day: "YYYY-MM-DD", topic: string, question: string, status: "assigned" | "completed", answer?: string, score?: number (1-10), feedback?: string, createdAt: Date, completedAt?: Date }`. Unique index `{ userId: 1, day: 1 }`.
- `dailyPracticeStreaks` (`_id` = userId): `{ current: number, best: number, lastDay: "YYYY-MM-DD", updatedAt: Date }`. Index `{ lastDay: 1 }` for the cron candidate scan.
- `dailyPracticeReminders`: `{ userId: ObjectId, day: "YYYY-MM-DD", createdAt: Date }`. Unique `{ userId: 1, day: 1 }` (the per-day dedupe claim); TTL index on `createdAt` (30 days). The claim is deleted if the send fails so a re-run can retry.
- `users`: new optional boolean `dailyPracticeReminders` (absent or true = opted in; false = opted out). Written only via `$set` on the user's own `_id`.
- Streak math: `nextStreak(prev, day)`: no prev -> `{1,1}`; `lastDay === day` -> unchanged; `lastDay === day - 1` -> `current + 1`; otherwise `current = 1`; `best = max(best, current)`.
- All four indexes (`dailyPractice`, `dailyPracticeStreaks`, `dailyPracticeReminders` x2 incl. TTL) go in `APP_INDEXES`.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getTodayPractice()` (action) | session (`getCurrentUserId`) | none | `{ day, question, topic, status, score?, feedback?, current, best }` or null when flag off / signed out |
| `submitDailyPractice(answer)` (action) | session | string 20-2000 chars | `{ success: true, view }` or `{ success: false, error, code? }` (AI limit and budget via `aiLimitActionResult` / `aiBudgetActionResult`) |
| `getPracticeReminderPref()` / `setPracticeReminderPref(enabled)` (actions) | session | boolean | `{ enabled }` / `{ success }` |
| `GET /api/cron/practice-reminders` | `Authorization: Bearer CRON_SECRET` (401 otherwise, incl. secret unset) | none | `{ ok, skipped?: "flag-off" \| "email-not-configured", considered, sent, failed }` counts only |
| `GET /api/practice/unsubscribe?t=<token>` | signed token, no login | token | small HTML page; 400 on invalid token |
| `POST /api/practice/unsubscribe?t=<token>` | signed token, no login | token | `{ ok: true }` or 400 |

Unsubscribe token: `base64url(userId) + "." + base64url(HMAC-SHA256(secret, "practice-unsub:v1:" + userId))`, verified with `timingSafeEqual`; secret from `getConfiguredAuthSecret()` (AUTH_SECRET or NEXTAUTH_SECRET), and if missing the sender skips the run and verification fails closed. Link base: `process.env.NEXTAUTH_URL || "http://localhost:3000"` (same as existing emails).

Order in the cron route: auth (401) -> flag -> `isEmailConfigured()` -> run. Logging uses counts and user ids only; never email addresses, tokens, or secrets. Provider errors keep using the existing `lib/email.ts` logging (status only).

## UI
- `DailyPracticeCard` (client component, flag via `useFeatureFlags`): loading, question + `<textarea>` with label and character hint + "Submit answer" button, submitting, completed (score, feedback, "Come back tomorrow"), error (with the existing AI-limit message), and streak line "Current streak N days, best M". Placed first in the main column of `SignedInHome` (`order-1`, with the other items shifted), compact (single card, no new page).
- Mono-safe styling per the `home-signed-in-redesign` rules: solid fills only (no `bg-gradient-*` on text-bearing controls), `text-slate-50/300/400` text, `text-indigo-300` links, focus `ring-2 ring-indigo-400`; buttons and the toggle `min-h-[44px]`; result region `aria-live="polite"`; errors `role="alert"`.
- Profile: `PracticeReminderToggle` as a `role="switch"` button with `aria-checked`, visible label "Daily practice reminders", 44px target, optimistic update with rollback on failure. Shown only when `dailyPractice.reminders` is on.
- Unsubscribe confirmation page is server-rendered minimal HTML (no PII), with a link to the app.

## Feature Flag / Env
- `lib/featureFlags.ts`: `dailyPractice: { enabled: NEXT_PUBLIC_FF_DAILY_PRACTICE !== "false", reminders: NEXT_PUBLIC_FF_DAILY_PRACTICE_REMINDERS !== "false" }` (both default on). `reminders` requires `enabled`. The cron route and the Profile toggle both check them. Document in `FEATURE_FLAGS.md`.
- New env vars (document in `EMAIL_SETUP.md`): `CRON_SECRET` (required for the cron to run; Vercel sends it as the Bearer token automatically when set), `DAILY_PRACTICE_REMINDER_CAP` (optional, default 200). Existing: `AUTH_SECRET`/`NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `RESEND_API_KEY`.
- `vercel.json`: `{ "crons": [{ "path": "/api/cron/practice-reminders", "schedule": "30 13 * * *" }] }`.
