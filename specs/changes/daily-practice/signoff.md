# Signoff: daily-practice

Generated: 2026-12-05T14:22:19Z
Branch: feature/daily-practice

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All tasks ticked |
| 2 Spec conformance | ✅ | Files match Impacted Files; constants now in `lib/dailyPractice/limits.ts`; extra `flagMeta.ts` labels and `secret-not-configured` skip are additive and fail-closed |
| 3 Acceptance criteria | ✅ | See below; 44px/mono styling checked by class name |
| 4 Safety & hygiene | ✅ | Actions use `getCurrentUserId`; cron constant-time Bearer; no console.log; env vars documented |
| 5 Jest | ✅ | 247 suites, 2570 tests pass |
| 6 tsc + build | ✅ | `tsc --noEmit` exit 0; `npm run build` exit 0 |

## Acceptance Criteria
- [x] Home card, flag-gated — `app/components/home/DailyPracticeCard.tsx:26-27,73-90`, `SignedInHome.tsx` (flag); test DailyPracticeCard.test.tsx (renders / flag off)
- [x] Same question per IST day, IST boundary — `lib/dailyPractice/istDay.ts:6-8`, `questions.ts:pickDailyQuestion`, persisted by `store.ts:assignPracticeDay`; tests istDay.test.ts, questions.test.ts
- [x] Topic source order CV, own, role pool — `questions.ts:pickDailyQuestion` and `app/daily-practice-actions.ts:48-60`; questions.test.ts
- [x] Submit 20-2000 chars, score and feedback, completed state — `app/daily-practice-actions.ts:73-102`, `DailyPracticeCard.tsx:100-106`; daily-practice-actions.test.ts, DailyPracticeCard.test.tsx
- [x] Same-day repeat: stored result, no AI, no streak change — `daily-practice-actions.ts:86-88`, atomic `store.ts:completePracticeDay`; test "returns the stored result on a repeat" and "lost race"
- [x] `enforceAiUse(userId,"interview")` before AI; limit/budget mapped — `daily-practice-actions.ts:90,105-107`; tests "guards, scores..." and "maps AI limit and budget errors"
- [x] Streak rules — `lib/dailyPractice/streak.ts:10-25`; streak.test.ts
- [x] Cron 401 — `app/api/cron/practice-reminders/route.ts:11-24`; route.test.ts "401..."
- [x] Flag-off / email-not-configured skips — `route.ts:25-30`; route.test.ts
- [x] Eligibility rule — `lib/dailyPractice/eligibility.ts:19-28`; eligibility.test.ts
- [x] Dedupe, cap, batches — `reminders.ts`, `store.ts:claimReminder`, unique index; reminders.test.ts
- [x] Unsubscribe link and List-Unsubscribe headers — `reminderEmail.ts`, `lib/email.ts` headers passthrough; reminderEmail.test.ts, email.headers.test.ts
- [x] No-login unsubscribe, invalid gives 400 — `app/api/practice/unsubscribe/route.ts`, `unsubscribeToken.ts`; route.test.ts, unsubscribeToken.test.ts
- [x] Profile toggle, 44px, accessible name — `app/profile/PracticeReminderToggle.tsx`, rendered in `app/profile/page.tsx`; PracticeReminderToggle.test.tsx
- [x] No emails/secrets in logs or responses — `reminders.ts` logs counts/ids; reminders.test.ts, cron route.test.ts
- [x] Indexes declared — `lib/db/indexes.ts:30-33`; indexes.test.ts
- [x] LAUNCH_PLAN Day 4 done + Owner action — `specs/LAUNCH_PLAN.md`

## Known issues
None. Vercel invoking the cron on schedule and visual layout cannot be tested locally (documented in test.md).
