# Tasks: daily-practice

## Implementation Checklist
- [ ] Add `types/dailyPractice.ts` (view and result types)
- [ ] Add `dailyPractice` flag group to `lib/featureFlags.ts`
- [ ] Add `lib/dailyPractice/istDay.ts` (IST day key, add/diff days)
- [ ] Add `lib/dailyPractice/streak.ts` (`nextStreak`, `displayStreak`)
- [ ] Add `lib/dailyPractice/questions.ts` (template bank, role pool, deterministic pick)
- [ ] Add `lib/dailyPractice/eligibility.ts` (pure reminder eligibility rule and constants)
- [ ] Add `lib/dailyPractice/unsubscribeToken.ts` (HMAC sign and verify)
- [ ] Add the four new indexes to `lib/db/indexes.ts`
- [ ] Add `lib/dailyPractice/store.ts` (assign/get/complete day, streak doc, opt-out pref, reminder claim/release)
- [ ] Add `lib/dailyPractice/scorer.ts` (one-turn `generateInterviewTurn` wrapper)
- [ ] Extend `lib/email.ts`: optional `headers` in `EmailOptions` passed to Resend and nodemailer
- [ ] Add `lib/dailyPractice/reminderEmail.ts` and `sendPracticeReminderEmail` in `lib/email.ts`
- [ ] Add `lib/dailyPractice/reminders.ts` (`runPracticeReminders`: select, claim, batch send, cap)
- [ ] Add `app/daily-practice-actions.ts` (get today, submit with `enforceAiUse`, reminder pref get/set)
- [ ] Add `app/api/cron/practice-reminders/route.ts` (Bearer auth, flag, email-configured guard)
- [ ] Add `app/api/practice/unsubscribe/route.ts` (GET and POST)
- [ ] Add `vercel.json` with the cron entry
- [ ] Add `app/components/home/DailyPracticeCard.tsx`
- [ ] Render the card in `app/components/home/SignedInHome.tsx` behind the flag
- [ ] Add `app/profile/PracticeReminderToggle.tsx` and render it in `app/profile/page.tsx`
- [ ] Write tests per `test.md`
- [ ] Update `FEATURE_FLAGS.md` and `EMAIL_SETUP.md` (flags, `CRON_SECRET`, cap, cron schedule)
- [ ] Update `specs/LAUNCH_PLAN.md`: Day 4 status `done`; add Owner action "Day 4: set `CRON_SECRET` in Vercel (a long random string); reminder emails also need `RESEND_API_KEY` from Day 2, until then the cron no-ops and reports `email-not-configured`"

## Notes
- Order: types and flag, pure lib, indexes and store, email extension, actions and routes, components, docs.
- Reuse `generateInterviewTurn(input, true)` with `resumeText: ""`, one turn, role and a single skill = the topic; do not add a new LLM client.
- Call `enforceAiUse` after validating the answer and after confirming the day is not already completed, before the AI call; map `AiLimitError` and `AiBudgetError` to the existing action results.
- Claim the reminder row before sending; release it on send failure.
- Never put email addresses, tokens or secrets in logs or responses; the unsubscribe token is only in the email link.
- `emailVerified` must be strictly `true` (matches `lib/auth.ts`).
