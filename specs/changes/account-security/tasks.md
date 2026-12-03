# Tasks: account-security

## Implementation Checklist
- [ ] 1. lib/security/authRateLimit.ts: `consumeAuthLimit(key, limit, windowMs)` using `auth_rate_limits` (hashed keys, unique + TTL indexes, atomic increment, fail closed) plus `hashKey` helper
- [ ] 2. lib/email.ts: sender resolution helper (`EMAIL_FROM_RESEND` -> `EMAIL_FROM` for Resend; `EMAIL_FROM` for Gmail), remove hard-coded address from `createTransporter` and `sendEmail`, throw clear config error when unset
- [ ] 3. lib/email.ts: Resend branch in `sendEmail` via fetch (Bearer, JSON body), true only on 2xx, log provider/status/id only
- [ ] 4. lib/email.ts: keep Gmail branch unchanged when `RESEND_API_KEY` is unset; verify no log includes key, password or recipient
- [ ] 5. lib/auth.ts: add `EmailNotVerifiedError extends CredentialsSignin` (`code = "email_not_verified"`); throw it in `authorize` after successful bcrypt compare when `user.emailVerified !== true`; make sure the catch block rethrows it instead of swallowing to null
- [ ] 6. lib/auth.ts: Google `signIn` callback: verified or password-less existing user keeps linking; unverified password account -> delete user doc + its `passwordResets`, insert new verified Google user, set `user.id` to the new id
- [ ] 7. app/actions.ts: rewrite `resendVerificationEmail` (validate email, IP then email rate limit, generic result for unknown/verified, rotate token and send only for unverified)
- [ ] 8. app/login/page.tsx: handle `result.code === "email_not_verified"`, message "Please verify your email first", "Resend verification email" button wired to the action, show generic result
- [ ] 9. next.config.js: `headers()` with CSP (dev adds `unsafe-eval`, prod adds `upgrade-insecure-requests`), nosniff, Referrer-Policy, Permissions-Policy
- [ ] 10. Tests per test.md (new files listed in design.md); keep existing auth, email and login tests green (update fixtures only where behaviour intentionally changed)
- [ ] 11. QUICK_START.md: Resend setup (account, add/verify denotes.co.in DNS records SPF/DKIM, API key, `RESEND_API_KEY`, `EMAIL_FROM_RESEND`, Gmail fallback, Vercel envs); EMAIL_SETUP.md: drop personal address from example, note `EMAIL_FROM` required
- [ ] 12. SECURITY_NOTES.md: mark the two auth follow-ups and the CSP follow-up resolved, document the CSP, header set, squatter replacement decision, and the remaining nonce follow-up
- [ ] 13. .claude/skills/denotes-project/SKILL.md: env list (`RESEND_API_KEY`, `EMAIL_FROM_RESEND`, `EMAIL_FROM`) and email stack line
- [ ] 14. specs/LAUNCH_PLAN.md: Day 2 status -> done
- [ ] 15. Run `npx tsc --noEmit`, `npm test`, `npm run build`; smoke-check that `/login`, `/`, `/topics`, `/audio-notes`, `/mock-interview` still load with the headers (no CSP console violations for Google sign-in, fonts, analytics)

## Notes
- Order: 1, 2-4 (independent), 5-6, 7, 8, 9, then tests, then docs.
- next-auth v5 beta.30: confirm `CredentialsSignin` is exported from `next-auth` and that `signIn("credentials", {redirect:false})` on the client returns `code`. Do not let the `authorize` try/catch convert the thrown error into `null`.
- `auth.google-verified.test.ts` and `auth.invite.test.ts` mock the users collection; the new `deleteOne`/`insertOne` paths may need mock additions.
- Other callers of `resendVerificationEmail` and `sendEmail` must keep compiling (grep before changing the return shape).
- Do not log recipient emails anywhere in the new code, including the rate limiter.
