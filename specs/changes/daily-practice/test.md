# Test Plan: daily-practice

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Home card shows question, answer box, streaks; absent when flag off | Card renders question, labelled textarea, "Current streak"/"best"; flag off renders nothing | app/components/home/__tests__/DailyPracticeCard.test.tsx | `@/app/daily-practice-actions`, FeatureFlagsProvider |
| 2 | Same question per IST day, changes next IST day, IST boundary | `istDayKey` flips at 18:30 UTC; same inputs give same pick; next day can differ | lib/dailyPractice/__tests__/istDay.test.ts, questions.test.ts | none |
| 3 | Topic source order CV, own topics, role pool | pick uses CV titles first, then topics, then role pool; fallback role "Software Engineer" | lib/dailyPractice/__tests__/questions.test.ts | none |
| 4 | Submit shows score and feedback, completed state | action returns score/feedback; card switches to completed | app/__tests__/daily-practice-actions.test.ts, DailyPracticeCard.test.tsx | mongodb, auth, generator |
| 5 | Same-day repeat: stored result, no AI call, no streak change | second submit returns existing view; generator and `enforceAiUse` not called again; streak unchanged | app/__tests__/daily-practice-actions.test.ts | mongodb, auth, generator, guard |
| 6 | AI guard applied; limit and budget block completion | `enforceAiUse(userId,"interview")` called before generator; AiLimitError and AiBudgetError give code results and day stays assigned | app/__tests__/daily-practice-actions.test.ts | guard, generator, mongodb, auth |
| 7 | Streak rules incl. missed day, best kept, display 0 when stale | consecutive increments; gap resets to 1; best preserved; IST-boundary (23:59 and 00:01 IST); `displayStreak` 0 if lastDay before yesterday | lib/dailyPractice/__tests__/streak.test.ts | none |
| 8 | Cron 401 for missing, wrong or unset secret | no header, wrong token, secret unset all 401, runner not called | app/api/cron/practice-reminders/__tests__/route.test.ts | reminders runner, email |
| 9 | Flag off and email unconfigured no-op | valid secret + flag off gives `skipped: "flag-off"`; unconfigured gives `skipped: "email-not-configured"`; nothing sent | app/api/cron/practice-reminders/__tests__/route.test.ts | featureFlags, `isEmailConfigured` |
| 10 | Eligibility rule | verified only; opted-out excluded; practised today excluded; never-practised excluded; lastDay 15 days ago excluded, 14 included; 3 reminders in 7 days excluded | lib/dailyPractice/__tests__/eligibility.test.ts | none |
| 11 | Per-user daily dedupe, global cap, batches | duplicate-key claim skips send; two runs same day send once; cap limits sends; failed send releases claim | lib/dailyPractice/__tests__/reminders.test.ts | mongodb, `sendPracticeReminderEmail` |
| 12 | Reminder has unsubscribe link and List-Unsubscribe headers | `headers` include `List-Unsubscribe` and `List-Unsubscribe-Post`; body has the link; Resend body and nodemailer options carry headers | lib/__tests__/email.headers.test.ts, lib/dailyPractice/__tests__/reminderEmail.test.ts | fetch, nodemailer |
| 13 | Unsubscribe token valid / invalid / tampered; no-login opt-out | valid token round-trips; flipped signature, altered userId, malformed, empty, missing secret all fail; GET and POST valid set opt-out, invalid gives 400 and no write | lib/dailyPractice/__tests__/unsubscribeToken.test.ts, app/api/practice/unsubscribe/__tests__/route.test.ts | mongodb, env secret |
| 14 | Profile opt-out toggle | switch has accessible name and `aria-checked`; click calls action; rollback on failure; hidden when flag off | app/profile/__tests__/PracticeReminderToggle.test.tsx | `@/app/daily-practice-actions` |
| 15 | No email addresses or secrets in logs or responses | spy on logger and responses in cron and unsubscribe tests: no `@` addresses, no secret or token strings | app/api/cron/practice-reminders/__tests__/route.test.ts, lib/dailyPractice/__tests__/reminders.test.ts | logger spy |
| 16 | New indexes declared | `APP_INDEXES` contains `dailyPractice` unique `{userId,day}`, streaks `{lastDay}`, reminders unique `{userId,day}` and TTL | lib/db/__tests__/indexes.test.ts (extend) | mongodb |
| 17 | LAUNCH_PLAN updated | Day 4 row `done`; Owner action mentions `CRON_SECRET` | none (reviewer reads file) | n/a |

## Notes
- Criterion 1 touch targets (44px) and mono-theme appearance are visual/layout and cannot be unit-tested; the reviewer records them as explicit gaps and checks class names (`min-h-[44px]`, no `bg-gradient-*`).
- Criterion 17 is a documentation check, verified by reading the file.
- Vercel actually invoking the cron on schedule cannot be tested locally; only the route contract is tested.
