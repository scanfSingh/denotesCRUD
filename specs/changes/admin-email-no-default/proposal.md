# Proposal: admin-email-no-default

## Problem Statement
`app/actions.ts` (~line 2631) builds the env admin list as `[process.env.ADMIN_EMAIL || "admin@example.com"]`. When `ADMIN_EMAIL` is not set, anyone who registers `admin@example.com` becomes an admin (admin console, flag overrides, RAG health, user admin). The admin-console-redesign signoff recorded this as a pre-existing risk. Secondary weaknesses found while exploring: the comparison `ADMIN_EMAILS.includes(user.email)` is case-sensitive, and `registerUser` stores `email.trim()` without lowercasing, so stored emails can be mixed case. The same raw list is used in the last-admin `$in` query.

## Goals
- An unset, empty or malformed `ADMIN_EMAIL` grants admin to nobody by email. Database admins (`isAdmin: true`) keep their role.
- `ADMIN_EMAIL` accepts one address or a comma-separated list, trimmed and lowercased; entries without "@" are dropped.
- One helper is the single source for the list, and every use site (isCurrentUserAdmin, isEnvAdmin, setUserAdmin env refusal, last-admin count) is consistent and case-insensitive.
- Admin by email requires a verified email: an account matching `ADMIN_EMAIL` but with `emailVerified` not exactly `true` is not an env admin.
- The new-deployment bootstrap path is documented, and a one-time warning (no emails) is logged when no admin can exist.

## Non-Goals
- No change to registration or login (emails are not lowercased on write, no migration of stored emails).
- Credentials login not checking `emailVerified` in general (an unverified credentials account can still sign in). Out of scope; follow-up. This change only stops such an account from being admin by email.
- Follow-up, not fixed here: an unverified credentials account registered with the admin address becomes admin when the real owner later signs in with Google (Google sign-in marks the existing account verified), and the squatter's password still works. Recorded in SECURITY_NOTES.md follow-ups.
- Changing how Google users are stored: they already get `emailVerified: true` at sign-in (lib/auth.ts), so no change to lib/auth.ts.
- No UI changes (UserDetailsPanel copy about "ADMIN_EMAIL setting" stays correct).
- No feature flag: this is a security fix and ships always-on, because a flag that could restore the insecure default defeats the purpose.
- No other hard-coded emails need handling: the array literal at actions.ts:2631 holds only the one expression (`process.env.ADMIN_EMAIL || "admin@example.com"`). The only other `admin@example.com` in the repo is a fixture in `app/__tests__/actions.email-privacy.test.ts` (a DB admin with `isAdmin: true`), which stays valid.

## Acceptance Criteria
- [ ] With `ADMIN_EMAIL` unset, a user whose email is `admin@example.com` (and no `isAdmin` flag) is not admin: `isCurrentUserAdmin()` returns false.
- [ ] With `ADMIN_EMAIL` unset, empty, whitespace-only, `,` or containing only entries without "@", the admin email list is empty and nobody is admin by email.
- [ ] `ADMIN_EMAIL=a@x.com` makes that user admin; `ADMIN_EMAIL=" A@x.com , b@y.com "` makes both users admin (trim + lowercase, comma list).
- [ ] A user stored as `Boss@Env-Admin.com` is admin when `ADMIN_EMAIL=boss@env-admin.com` (and the reverse).
- [ ] A database admin (`isAdmin: true`) is still admin with `ADMIN_EMAIL` unset, and also when unverified.
- [ ] A user whose email matches `ADMIN_EMAIL` but whose `emailVerified` is false or missing is not admin (`isCurrentUserAdmin()` false); the same user with `emailVerified: true` is admin.
- [ ] A Google sign-in with the admin address is admin: Google users are stored with `emailVerified: true` (new users and existing users updated at sign-in), so no extra marker is needed.
- [ ] An unverified user matching `ADMIN_EMAIL` has `isEnvAdmin` false in `getAllUsersForAdmin` and `getAdminStats.recentUsers`, and `setUserAdmin` does not treat them as an env admin.
- [ ] The last-admin count's email clause requires `emailVerified: true`, so an unverified env-matching user does not count as another admin.
- [ ] `getAllUsersForAdmin` and `getAdminStats.recentUsers` set `isEnvAdmin` true only for users matching the env list (case-insensitively); with the env unset it is false for everyone.
- [ ] `setUserAdmin(target, false)` still refuses an env admin (including a mixed-case stored email) with the existing ADMIN_EMAIL message.
- [ ] The last-admin check counts other users with `isAdmin: true` or an email matching the env list case-insensitively; with the env unset only `isAdmin: true` users count, so removing the only database admin is refused.
- [ ] The env list is read lazily on each call (changing `process.env.ADMIN_EMAIL` between calls changes the result without re-importing the module).
- [ ] When the env list is empty and no user has `isAdmin: true`, one warning is logged per process (first admin check by a non-admin); it contains no email address.
- [ ] No log line produced by the new code contains an email address.
- [ ] QUICK_START.md, SECURITY_NOTES.md, RAG_CHAT_SETUP.md and the denotes-project SKILL.md env list describe `ADMIN_EMAIL` (comma list, no default, verified email required, bootstrap options).

## Background
- `app/actions.ts` 2631: `const ADMIN_EMAILS = [process.env.ADMIN_EMAIL || "admin@example.com"]`, evaluated at module load.
- Uses: `isCurrentUserAdmin` (2655), `getAllUsersForAdmin` (2722-2723), `getAdminStats.recentUsers` (2783-2784), `setUserAdmin` env refusal (2837) and last-admin `countDocuments` with `email: { $in: ADMIN_EMAILS }` (2854).
- Every other admin gate (`app/admin/layout.tsx`, `app/rag-actions.ts`, `app/feature-flags-actions.ts`, `app/api/rag/health/route.ts`, Navigation) calls `isCurrentUserAdmin`, so fixing it fixes them all. `lib/auth.ts` has no admin logic and there is no `middleware.ts`.
- `registerUser` stores `email.trim()` (not lowercased); credentials login and `resendVerificationEmail` match the exact string; Google sign-in stores the provider email. So stored case varies.
- `UserDetailsPanel.tsx` only renders the `isEnvAdmin` flag and static copy; no change needed.
- Verification storage: `registerUser` sets `emailVerified: false`, set true on email verification; Google sign-in inserts `emailVerified: true` and sets it on existing users lacking it (lib/auth.ts 114, 132-135). `provider` is not a reliable marker (existing credentials users with no provider get it set to google), so `emailVerified === true` is the single signal.
- Docs: QUICK_START.md, SECURITY_NOTES.md and EMAIL_SETUP.md do not mention `ADMIN_EMAIL` today; RAG_CHAT_SETUP.md (line 124) refers to `ADMIN_EMAILS` in `app/actions.ts`; the SKILL.md env list omits it.
