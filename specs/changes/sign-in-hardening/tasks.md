# Tasks: sign-in-hardening

Five parts, in order, one commit each. Inside a part the backend tasks come first, then the frontend tasks. Do not start a part before the previous one is committed: `lib/auth.ts`, `app/actions.ts` and `app/login/page.tsx` change in several parts.

**Ownership** (including the tests beside the files)
- **backend-engineer**: `lib/**`, `app/actions.ts`, `app/account-link-actions.ts`, `app/api/**`, `app/privacy/**`, `app/robots.ts`, `app/__tests__/**` except the two files below, `next.config.js`, `scripts/**`, `package.json`, all `.md` files.
- **frontend-engineer**: `app/login/**`, `app/verify-email/**`, `app/forgot-password/**`, `app/reset-password/**`, `app/profile/page.tsx` and its tests, `app/components/**`, `app/layout.tsx`, `app/__tests__/public-headings.test.tsx`, `app/__tests__/seo-metadata.test.ts`.

**Commands**: `npx jest <files>` while working. End of every part: `npx tsc --noEmit`, `npm test`, `npm run build`. No linter. Before this change `tsc` is clean and all 441 suites (5,827 tests) pass. Between the backend and frontend tasks of a part, page tests or `tsc` may fail only on the changed results named there.

Write the failing test first (`test.md`).

## Part 1: password attempts (commit 1)
- [x] 1.1 backend: `clientIp`, `addressKey`; use `clientIp` in `withinMailLimits` (AC-1.4)
- [x] 1.2 backend: `getAuthStore`, `countAttempt`; existing exports unchanged (AC-1.3, 1.4, 1.9). After 1.1
- [x] 1.3 backend: `passwordAttempts.ts` (AC-1.1 to 1.4, 1.7, 1.9). After 1.2
- [x] 1.4 backend: `authorize` steps 1 to 6 with today's `findOne`, `TooManyAttemptsError` (AC-0.1, 1.5). After 1.3
- [x] 1.5 backend: `updateUserProfile` (AC-1.8). After 1.3
- [x] 1.6 backend: `dataMap.ts` text, privacy page, `SECURITY_NOTES.md` (AC-0.5, 0.7)
- [x] 1.7 frontend: login limit message with focus, and wrong-password focus (AC-1.6). After 1.4
- [x] 1.8 frontend: Profile messages with links, focus and `UNREACHABLE` (AC-1.8). After 1.5

## Part 2: confirmation (commit 2)
- [ ] 2.1 backend: `findByAddress` and the `email` index (rules of AC-3.8, 3.9)
- [ ] 2.2 backend: `createAccount` without reservation, `passwordRules.ts`. After 2.1
- [ ] 2.3 backend: `confirmation.ts`, and the first two actions of `account-link-actions.ts` (AC-2.2 to 2.5, 2.7, 2.8, 2.10). After 2.2
- [ ] 2.4 backend: `registerUser`, `resendVerificationEmail` (AC-2.1, 2.6). After 2.3
- [ ] 2.5 backend: `googleAccount.ts`; `lib/auth.ts` calls it (AC-0.3, 0.4, 2.9). After 2.3
- [ ] 2.6 backend: old route redirects (AC-2.4, 2.7); both emails; `robots.ts`; documents. After 2.3
- [ ] 2.7 frontend: export `TEXT_BUTTON`; sign-up form without password; inbox texts; login messages for waiting accounts and `verified=true` (AC-2.1, 2.11). After 2.4
- [ ] 2.8 frontend: `useLinkToken`, `LinkCheck`, `/verify-email` with layout; add it to `public-headings` (AC-2.2, 2.4, 2.8, 4.6). After 2.3, 2.7

`/reset-password` keeps working on its old code until part 3.

## Part 3: reset and addresses (commit 3)
- [ ] 3.1 backend: `resetPasswordError`, `passwordReset.ts`, `checkResetLink` (AC-3.4 to 3.6, 1.7)
- [ ] 3.2 backend: `requestPasswordReset`, `resetPassword` (AC-3.1 to 3.5). After 3.1
- [ ] 3.3 backend: `authorize` uses `findByAddress` (AC-3.8, 3.9)
- [ ] 3.4 backend: documents. After 3.2
- [ ] 3.5 frontend: `/forgot-password` (AC-3.1, 3.9). After 3.2
- [ ] 3.6 frontend: `/reset-password` with `useLinkToken` and `LinkCheck` (AC-3.7). After 3.1, 3.2
- [ ] 3.7 frontend: login hint; sign-in checks only for non-empty fields (AC-3.8, 3.9). After 3.3

## Part 4: analytics and referrers (commit 4)
- [ ] 4.1 backend: `cleanEventUrl` (AC-4.1, 4.2, 4.5)
- [ ] 4.2 backend: `strict-origin`; test that the redirect and the log calls hold no token beyond the redirect target; privacy page and `SECURITY_NOTES.md` (AC-4.3, 4.4, 4.7)
- [ ] 4.3 frontend: `SiteAnalytics` in `app/layout.tsx` (AC-4.1, 4.2). After 4.1
- [ ] 4.4 frontend: `callbackUrl: returnTo` for password sign-in on `/login` (AC-4.6)

## Part 5: one account per address (commit 5)
- [ ] 5.1 backend: `lib/invites/__testutils__/fakeDb.ts` reports 11000 for an `_id` that exists, on insert and upsert; full Jest run
- [ ] 5.2 backend: reservation inside `createAccount` (AC-5.1 to 5.5). After 5.1
- [ ] 5.3 backend: report script and `package.json` entry (AC-5.6, 5.7)
- [ ] 5.4 backend: `SKILL.md`, `SECURITY_NOTES.md`. After 5.2, 5.3
- [ ] 5.5 backend: the browser check in `test.md` on the final build; frontend-engineer fixes what it finds in frontend files

No frontend feature work in part 5.
