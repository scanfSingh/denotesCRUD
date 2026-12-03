# Design: account-security

## Approach
Four independent pieces in one change.

**Verified sign-in.** `authorize` throws a `CredentialsSignin` subclass (`code = "email_not_verified"`) only after the password has been proven correct and `emailVerified !== true`. Every other failure still returns `null` (generic error), so an attacker without the password learns nothing. The login page reads `result.code` from `signIn(..., {redirect:false})`; for that code it shows "Please verify your email first" and the "Resend verification email" button. `resendVerificationEmail` becomes enumeration-safe and rate limited. Legacy users with a missing `emailVerified` are treated as unverified (strict `=== true`); they recover via resend (decision: strictness over convenience, the admin check already uses the same rule).

**Google vs. squatted account** (decision). Three cases in the `signIn` callback:
- No user: create verified Google user (unchanged).
- Existing user that is verified, or has no password (Google-only): link as today (same `_id`, data kept). Verified linking is retained because the email owner was proven by a verification link.
- Existing user with a password and `emailVerified !== true`: **replace the account**. Delete the old user document and its `passwordResets` rows, insert a new verified Google user (new `_id`, no password, no `isAdmin`, no pending invite hash), use the new id. Justification: merging would expose whatever the squatter wrote into the account (notes, shared topics, friend edges) to the real owner and, worse, keep the squatter's credential and `isAdmin`/env-admin eligibility; merely clearing the password still leaves squatter-planted content and any live JWT session pointing at the real owner's account. A new `_id` makes the real owner's account start clean, and the squatter's already-issued JWT (sessions are stateless) only reaches orphaned data keyed to the old id, which no longer maps to any user. The squatter's orphaned data is not deleted here (non-goal; future cleanup job). Pending email invites are redeemed for the new id by the existing `redeemInvitesForGoogleSignIn`.

**CSP in `next.config.js` `headers()`** (decision). Middleware is not used in the repo and would run on every request; static `headers()` fits and is testable by requiring the config. Nonces would need middleware plus fully dynamic rendering of every page (losing static/ISR) and plumbing into Next's inline hydration scripts and the JSON-LD script; too invasive for a launch week. So: enforcing policy with `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'` (no `unsafe-eval` in production; added only in development for React refresh), `style-src 'self' 'unsafe-inline'` (Tailwind/Next inline styles, Tiptap). The residual risk is mitigated because every raw-HTML sink is sanitised (`SafeHtml`, guard test). Recorded as a follow-up in SECURITY_NOTES.md (move to nonces). No Report-Only phase: the owner prefers enforcing, and the allowlist below was derived from code.

Policy (one line joined by `; `):
- `default-src 'self'`
- `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net` (+ `'unsafe-eval'` in dev). jsDelivr is needed for onnxruntime-web wasm/mjs loaded by transformers.js in the Kokoro worker.
- `style-src 'self' 'unsafe-inline'`
- `img-src 'self' data: blob: https:` (user HTML images, Google avatars)
- `font-src 'self' data:` (next/font self-hosts)
- `media-src 'self' blob: data:` (audio notes playback, Kokoro audio)
- `connect-src 'self' https://huggingface.co https://*.huggingface.co https://cdn.jsdelivr.net https://vitals.vercel-insights.com https://va.vercel-scripts.com` (Kokoro model download incl. its CDN redirects; Vercel Analytics)
- `worker-src 'self' blob:`
- `form-action 'self' https://accounts.google.com` (sign-in redirect chain)
- `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `upgrade-insecure-requests` (production only)

Other headers: `X-Content-Type-Options: nosniff`; `Referrer-Policy: strict-origin-when-cross-origin`; `Permissions-Policy: microphone=(self), camera=(self), geolocation=(), payment=(), usb=()`. Camera stays for self because `useInterviewMedia` calls `getUserMedia({video:true})`. Applied with source `/(.*)`. The implementer should build the policy in a small pure module `lib/security/csp.ts` (`buildCsp({isDev})`) required by `next.config.js` through a tiny JS-compatible path, or, if the TS require is awkward, define it inline in `next.config.js` and test by `require("../../next.config.js")`. Decision: inline in `next.config.js`, exporting nothing new beyond the config; tests call `nextConfig.headers()`.

**Email** (decision). `sendEmail` branches: `RESEND_API_KEY` set -> `fetch("https://api.resend.com/emails")` with `Authorization: Bearer`, JSON `{from, to:[to], subject, html, text}`; no SDK (one endpoint, avoids a dependency). Else nodemailer Gmail as today. Sender: Resend uses `EMAIL_FROM_RESEND` falling back to `EMAIL_FROM`, because once the owner flips to Resend the sender must be an address on the verified domain (e.g. `Denotes <noreply@denotes.co.in>`-style address) while the Gmail fallback still needs the Gmail address in `EMAIL_FROM`. Display name stays `"Denotes App"`. The hard-coded address is removed from both `createTransporter` and `sendEmail`; a missing sender throws a clear configuration error that `sendEmail` catches and logs (key names only) and returns false. Logs carry only the provider, status code and messageId/Resend id; never keys, `to`, or response bodies that may echo recipients.

**Rate limiting** (decision). New `lib/security/authRateLimit.ts` modelled on `lib/aiLimits/store.ts`: collection `auth_rate_limits`, doc `{key, windowStart, count, expiresAt}`, unique index on `key`, TTL on `expiresAt`, atomic `findOneAndUpdate` upsert increment. Keys: `resend:email:<sha256(lowercased email)>` limit 3 per hour; `resend:ip:<sha256(ip)>` limit 10 per hour. IP read via `headers()` `x-forwarded-for` first entry (Vercel sets it). Fails closed on store error (nothing sent, generic result). Check order: IP, then email, before touching the users collection. Raw email/IP are never stored.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/auth.ts | modify | `EmailNotVerifiedError`; `authorize` check after bcrypt; Google squatter replacement in `signIn` |
| lib/security/authRateLimit.ts | add | hashed-key counters, `consumeAuthLimit` |
| app/actions.ts | modify | `resendVerificationEmail` generic result + rate limit; also normalise lookup case-insensitively like other flows is out of scope |
| app/login/page.tsx | modify | read `result.code`, show message and resend button, generic resend feedback |
| lib/email.ts | modify | Resend branch, sender resolution, no default address, safe logging |
| next.config.js | modify | `headers()` with CSP and friends |
| lib/__tests__/auth.verified-signin.test.ts | add | authorize cases |
| lib/__tests__/auth.google-squatter.test.ts | add | signIn callback cases (existing `auth.google-verified.test.ts` must keep passing, update if its fixtures need it) |
| lib/security/__tests__/authRateLimit.test.ts | add | |
| lib/__tests__/email.resend.test.ts | add | Resend/Gmail/no-sender/logging |
| lib/__tests__/nextConfig.headers.test.ts | add | CSP assertions |
| app/__tests__/resendVerification.test.ts | add | action behaviour |
| app/login/__tests__/page.unverified.test.tsx | add | UI |
| lib/__tests__/email.logging.test.ts | modify if needed | keep green after logging change |
| QUICK_START.md, EMAIL_SETUP.md | modify | Resend setup, DNS, env; remove personal address from the example |
| SECURITY_NOTES.md | modify | mark follow-ups resolved; add CSP section and nonce follow-up |
| .claude/skills/denotes-project/SKILL.md | modify | env list and email line |
| specs/LAUNCH_PLAN.md | modify | Day 2 -> done |

## Data Model
- New collection `auth_rate_limits`: `{ key: string (unique), count: number, windowStart: Date, expiresAt: Date (TTL) }`.
- `users`: no new fields. Squatter replacement deletes one document and inserts a new Google user (`provider: "google"`, `providerId`, `emailVerified: true`). `passwordResets` rows for the deleted `userId` are deleted.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `resendVerificationEmail(email)` (app/actions.ts) | No (pre-login, rate limited by email+IP) | email string | always `{success:true, message:"If an account exists and is unverified, a verification email has been sent."}`; `{success:false, error:"Too many requests. Please try again later."}` only when rate limited; invalid/empty email -> generic validation error |
| next-auth credentials `authorize` | n/a | email, password | user, `null`, or throws `EmailNotVerifiedError` (code `email_not_verified`) after a correct password |
| `/api/auth/verify-email` | No | token | unchanged |

## UI
`app/login/page.tsx` (already a client component): on `result.code === "email_not_verified"` set error "Please verify your email first" and `showResendVerification`. The button label is "Resend verification email"; it calls `resendVerificationEmail(formData.email)` and shows the generic returned message as success text. The existing expired-token path keeps working. No new routes. If the next-auth client in this version does not surface `code`, fall back to `result.error === "email_not_verified"`/`"CredentialsSignin"` handling and confirm during implementation (note in tasks).

## Feature Flag / Env
No feature flag: security fix, not switchable (same as prior security changes).
Env: `RESEND_API_KEY` (optional; enables Resend), `EMAIL_FROM_RESEND` (optional; Resend sender, falls back to `EMAIL_FROM`), `EMAIL_FROM` (Gmail sender, now required for the Gmail path, no default), `EMAIL_PASSWORD`/`EMAIL_APP_PASSWORD` unchanged. Document in QUICK_START.md, EMAIL_SETUP.md and the skill env list. Gmail keeps working unchanged on Vercel as long as `EMAIL_FROM` is already set there (owner should confirm it is).
