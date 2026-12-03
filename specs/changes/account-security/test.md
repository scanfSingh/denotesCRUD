# Test Plan: account-security

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Unverified correct-password sign-in blocked | `authorize` rejects with an error whose `code` is `email_not_verified` for `emailVerified` false and for missing field | lib/__tests__/auth.verified-signin.test.ts | `@/lib/mongodb`, bcryptjs, `@/lib/logger` |
| 2 | Wrong password / unknown email / no-password account stay generic | `authorize` returns null in each case (never the verified error) | lib/__tests__/auth.verified-signin.test.ts | same |
| 3 | Verified user still signs in | `authorize` returns user with id/email | lib/__tests__/auth.verified-signin.test.ts | same |
| 4 | Login page shows message + resend button | after `signIn` resolves `{error, code:"email_not_verified"}` the text "Please verify your email first" and button "Resend verification email" render; generic "Invalid email or password" for other errors; clicking calls `resendVerificationEmail` with the typed email and shows the returned message | app/login/__tests__/page.unverified.test.tsx | `next-auth/react`, `next/navigation`, `../actions`, `../invite-actions` |
| 5 | Resend is enumeration-safe | identical success result for unknown, verified, unverified; email sent and token rotated only for unverified | app/__tests__/resendVerification.test.ts | `@/lib/mongodb`, `@/lib/email`, `next/headers`, `@/lib/security/authRateLimit` |
| 6 | Resend rate limited per email and IP | when limiter denies (either key) the action returns the "too many requests" result, sends no email, does not query users | app/__tests__/resendVerification.test.ts | same |
| 6b | Counters hashed and atomic | keys passed to Mongo are sha256 hex, never contain the raw email/IP; over-limit after N calls; limiter store error fails closed | lib/security/__tests__/authRateLimit.test.ts | `@/lib/mongodb` |
| 7 | Unverified user can still verify | existing verify-email route test still passes (token sets `emailVerified: true`) and `authorize` then succeeds for that user | app/api/auth/verify-email/__tests__/route.invite.test.ts (existing) + lib/__tests__/auth.verified-signin.test.ts | existing mocks |
| 8 | Verified account linking preserved | callback with existing verified user: no deleteOne/insertOne, `user.id` equals existing `_id`; Google-only existing user same | lib/__tests__/auth.google-squatter.test.ts (and existing auth.google-verified.test.ts) | `@/lib/mongodb`, `@/lib/featureFlags` |
| 9 | Unverified password account replaced | callback with existing unverified password user: deleteOne on old `_id`, passwordResets deleted by userId, insertOne verified Google doc without password/isAdmin, `user.id` is the new inserted id not the old | lib/__tests__/auth.google-squatter.test.ts | same |
| 10 | New email still creates Google user | insertOne with `emailVerified: true` | lib/__tests__/auth.google-squatter.test.ts | same |
| 11 | CSP directives present | `nextConfig.headers()` has one `/(.*)` rule; CSP string contains `default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `worker-src 'self' blob:`, `media-src`, huggingface, jsdelivr, `form-action` with accounts.google.com, vercel-insights | lib/__tests__/nextConfig.headers.test.ts | none (require config; set `NODE_ENV` via jest env) |
| 12 | Other headers | nosniff, Referrer-Policy value, Permissions-Policy contains `microphone=(self)` and `camera=(self)` | lib/__tests__/nextConfig.headers.test.ts | none |
| 13 | unsafe-eval dev only | production config lacks `'unsafe-eval'`; development includes it | lib/__tests__/nextConfig.headers.test.ts | `jest.resetModules` with env |
| 14 | Resend send | fetch called once with `https://api.resend.com/emails`, `Authorization: Bearer <key>`, body from/to/subject/html/text; true on 200, false on 4xx/5xx and network error; nodemailer `createTransport` not called | lib/__tests__/email.resend.test.ts | global `fetch`, `nodemailer`, `@/lib/logger` |
| 15 | Gmail fallback unchanged | without `RESEND_API_KEY`, `createTransport` called with gmail service and `sendMail` receives from using `EMAIL_FROM`; fetch not called | lib/__tests__/email.resend.test.ts | same |
| 16 | No default sender | no `EMAIL_FROM` -> false, logged error is a config message, `createTransport` never given the old address; source grep test: no `scanfvaibhav` in `lib/email.ts` | lib/__tests__/email.resend.test.ts | same |
| 17 | Resend sender resolution | `EMAIL_FROM_RESEND` preferred; falls back to `EMAIL_FROM`; neither -> false | lib/__tests__/email.resend.test.ts | same |
| 18 | No secrets or recipients in logs | with a Resend error body echoing the recipient, serialized logger calls contain neither the key, password nor the `to` address | lib/__tests__/email.resend.test.ts (and existing email.logging.test.ts) | `@/lib/logger` spies |
| 19 | Docs updated | QUICK_START mentions `RESEND_API_KEY`, `EMAIL_FROM_RESEND`, denotes.co.in DNS; SECURITY_NOTES, skill env list, LAUNCH_PLAN Day 2 updated | n/a (reviewer reads files) | n/a |

## Notes
- Criterion 19 is a documentation check; the reviewer verifies it by reading the files, not a unit test.
- Real browser behaviour of the CSP (no violations on Google sign-in, Kokoro model download, Vercel Analytics, microphone prompt) cannot be unit-tested; the unit test only asserts the header string. Record as an explicit gap and rely on the manual smoke check in tasks.md item 15 and `npm run build`.
- Real DNS/domain verification with Resend and live Gmail delivery are owner actions and not testable here.
- Next-auth internals (`CredentialsSignin` error propagation through `signIn`) are exercised by calling `authOptions.providers[...]authorize` directly with next-auth mocked where needed; the client-side `code` surfacing is covered through the mocked `signIn` result in the login page test.
