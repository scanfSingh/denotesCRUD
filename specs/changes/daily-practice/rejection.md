# Rejection: daily-practice

Gates 1-5 passed (tasks all ticked; tsc exit 0; full Jest 247 suites / 2570 tests pass). Gate 6 failed.

## Gate 6 — `npm run build` fails (code error, not env)

`app/daily-practice-actions.ts:25-26` exports non-function constants from a `"use server"` file:

```
Error: Only async functions are allowed to be exported in a "use server" file.
export const MIN_ANSWER_LENGTH = 20;
export const MAX_ANSWER_LENGTH = 2000;
Import trace: app/daily-practice-actions.ts -> app/profile/PracticeReminderToggle.tsx -> app/profile/page.tsx
```

Fix: remove the `export` keyword from both constants (nothing else in the repo imports them; grep confirmed), or move them to a non-server module such as `lib/dailyPractice/limits.ts` and import from there. Then re-run `npm run build`. Jest and tsc do not catch this, so build must be re-verified.

## Notes on the developer-flagged items (no action needed)
- `jest.mock("@/app/daily-practice-actions", ...)` lines added to `home-page.test.tsx` and `SignedInHome.jobready.test.tsx` only stub the new module; no assertions removed, skipped or weakened.
- `lib/admin/flagMeta.ts`: additive labels/needs for the new flags only.
- `vercel.json` is new (no prior file in the repo); contains only the `crons` entry.
- Extra skip reason `secret-not-configured` is reasonable fail-closed behaviour; reminder cap counting sent+failed with claim release is safe (conservative). Consider adding `secret-not-configured` to the design/type doc, optional.
