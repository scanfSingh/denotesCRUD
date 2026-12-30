# Security notes: user-authored HTML

## Policy
- Topic descriptions are Tiptap HTML. They are sanitised with `sanitizeHtml` (`lib/security/sanitizeHtml.ts`, built on `sanitize-html`, allowlist based, idempotent, no DOM needed) at **render time** (always, covers existing stored data) and at **write time** in `createTopic` / `updateTopic`.
- Rendering goes through `app/components/SafeHtml.tsx`. It and `app/components/JsonLd.tsx` (JSON-LD built from static text and feature flags, `<` escaped) are the only raw-HTML sinks allowed.
- Allowed: headings 1-3, paragraphs, lists, bold/italic/underline/strike, code and code blocks (`language-*` class), blockquote, hr, br, links, images, `text-align` styles. Link and image classes are limited to the editor's own Tailwind classes.
- URL schemes: `http`, `https`, `mailto` and relative on links; `http`, `https` and relative on images, plus embedded base64 raster images (`data:image/png|jpeg|gif|webp;base64,...`) on `img src` only. `data:image/svg+xml` and every other `data:` URL are removed. Every link gets `rel="noopener noreferrer"`; `target` survives only as `_blank`.
- `sanitizeUrl` (http/https/relative only) gates RAG chat source links.
- `lib/email.ts` escapes every user-controlled value with `escapeHtml` (`lib/security/escapeHtml.ts`).
- The invite email (`sendInviteEmail`) escapes the inviter name and URL, takes no custom message and never contains the invited address. See INVITES_SETUP.md.
- Notes, summaries, transcripts, task text, interview feedback and RAG answers render as React text nodes; `stripHtml` output (`lib/home/summary.ts`) is text only.

## Guard test
`lib/security/__tests__/noRawHtmlSinks.test.ts` fails when `dangerouslySetInnerHTML`, `innerHTML =`, `outerHTML`, `insertAdjacentHTML` or `document.write` appears in non-test source under `app/` or `lib/` outside the allowlist. Add new HTML rendering through `SafeHtml`, not by extending the allowlist.

## Decisions
- No feature flag: this is a security fix and must not be switchable off.
- No data migration: stored descriptions are sanitised on render.
- Jest: `sanitize-html` depends on ESM-only `htmlparser2`; `jest.config.ts` lets those nested packages through the transform.

## Content-Security-Policy and headers
Set in `next.config.js` `headers()` for every path (`/(.*)`); tested in `lib/__tests__/nextConfig.headers.test.ts`.
- Enforcing CSP (no Report-Only phase): `default-src 'self'`; `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net` (jsDelivr serves onnxruntime-web for the Kokoro worker); `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob: https:`; `font-src 'self' data:`; `media-src 'self' blob: data:`; `connect-src` for self, huggingface.co (+ subdomains), jsDelivr and Vercel Analytics; `worker-src 'self' blob:`; `form-action 'self' https://accounts.google.com`; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`.
- Development adds `'unsafe-eval'` (React refresh); production has no `unsafe-eval` and adds `upgrade-insecure-requests`.
- Also: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin` (every page and redirect passes on at most the origin), `Permissions-Policy: microphone=(self), camera=(self), geolocation=(), payment=(), usb=()` (camera stays for the interview media hook).
- Decision: static headers, not nonces. Nonces need middleware and fully dynamic rendering of every page.

### Follow-up (not done)
- Move to nonce-based `script-src` and drop `'unsafe-inline'` for scripts. Residual risk is limited because every raw-HTML sink is sanitised (`SafeHtml`, guard test).
- Browser behaviour of the CSP (Google sign-in, Kokoro download, analytics) is covered by a manual smoke check only.

## Auth secret

- `lib/security/authSecret.ts` is the only place that reads `AUTH_SECRET` / `NEXTAUTH_SECRET` (`AUTH_SECRET` first, as next-auth does).
- In production a missing, old-default or placeholder secret fails the auth request (resolved lazily, never at import or `next build`). A secret under 32 characters warns once. The secret value is never logged or echoed.
- Outside production a development-only fallback is used with one loud warning. Invite tokens never use it (`getInviteSecret` throws instead).
- Generate with `openssl rand -base64 32`; set for Production and Preview in Vercel. Setup steps are in QUICK_START.md.

## Admin by email

- `ADMIN_EMAIL` (one address or a comma list) is parsed by `lib/admin/adminEmails.ts`: trimmed, lowercased, entries without `@` dropped. There is **no default address**; unset or empty means nobody is an admin by email.
- Matching is case-insensitive (stored emails are not normalised). The env is read on every call.
- An env admin must have `emailVerified: true`. An unverified account with the admin address is not admin, is not shown as an env admin, and does not count in the last-admin check.
- Database admins (`isAdmin: true`) are unaffected, even if unverified.
- Bootstrap steps are in QUICK_START.md ("Admin access").
- No feature flag: this is a security fix and must not be switchable off.

## Sign-in, confirmation and Google
- Finding an account: `lib/account/findByAddress.ts` is one query. It uses the account stored with exactly the typed address (the first confirmed one, else the first). Without one, it uses the account that differs only in the case of A to Z; of several such accounts, the only confirmed one, otherwise none.
- Sign-up (`registerUser`) takes a name and an address and stores no password. Accounts are added only by `lib/account/createAccount.ts`. Every accepted request sends one email and returns only whether the send succeeded: a confirmation link for a new or waiting account, `sendAccountExistsEmail` for a confirmed one, whose document is not changed.
- Confirmation (`lib/account/confirmation.ts`): the link opens `/verify-email`, where the password is chosen. Opening it changes nothing; submitting confirms the address, saves the password and redeems invites. A link lasts 24 hours, confirms once, and is replaced when a new one is sent. Only its sha256 hash is stored (`verificationTokenHash`). `GET /api/auth/verify-email` only redirects to the page.
- `resendVerificationEmail` gives the same reply to every accepted request. The lookup, the new link and the send run after the reply (`after()` from `next/server`), and a link is sent only for an account waiting for confirmation.
- `registerUser`, `resendVerificationEmail` and `requestPasswordReset` are limited by hashed IP (10/hour) and hashed email (3/hour) in `auth_rate_limits` (`lib/security/authRateLimit.ts`, fails closed), with the key prefixes `signup:`, `resend:` and `reset:`. The limits apply before the users collection is read, and the limited reply is the same for every address.
- Credentials `authorize` throws `EmailNotVerifiedError` (`code = "email_not_verified"`) only after the password is correct and `emailVerified !== true`. The login page then asks to confirm the email and offers a new link.
- `lib/security/emailAddress.ts` (`parseSingleEmail`) is the one definition of a valid address for signup, resend, reset and invites. `sendEmail` applies it to every recipient. Sign-in does not use it.
- Google sign-in (`lib/account/googleAccount.ts`): Google confirms the address. A confirmed account keeps its id, name, data and password. An account with a provider that is not confirmed yet keeps its id, name and data, and a password can be added through a reset link. An account waiting for confirmation without a password becomes a Google account with the same id and Google's name, and its confirmation and reset links end. One that has a password is replaced by a new account.
- Password reset (`lib/account/passwordReset.ts`): `requestPasswordReset` gives one reply to every accepted request. The lookup, the link and the send run after the reply; an account being deleted gets no link. A link lasts 1 hour and works once, and only its sha256 hash is stored (`passwordResets.tokenHash`). `/reset-password` checks the link when it opens, which changes nothing. A reset saves the password exactly as typed, ends the account's other reset links and keeps the Google provider. On an account waiting for confirmation it also confirms the address, ends the confirmation link and redeems invites.
- Sign-in uses the same lookup, with the address as typed.
- One address, one account: `createAccount` first reserves an account id in `auth_rate_limits` (`account-claim:` plus a sha256 code of the address, A to Z folded), then looks the address up, then inserts with that id. Requests at the same moment share the id, so one insert succeeds. The reservation is released once an account with this address is visible and expires after 15 minutes. `npm run users:duplicate-emails` lists existing duplicates by id.
- Each of these changes is one conditional update, so when two requests meet, one applies and the other reads the new state.

## Analytics addresses
- `app/components/SiteAnalytics.tsx` passes every event through `lib/analytics/cleanEventUrl.ts`. The reset, confirmation, invite and login-with-invite pages are reported by path only (`/invite/[token]`); an address that cannot be read is not reported.

## Password attempts
- `lib/security/passwordAttempts.ts` limits password checks at sign-in (per address) and in Profile (per account), counted separately. In each 15-minute window: 10 attempts from one source and 100 from all sources together. A source is the client IP (`lib/security/clientIp.ts`, first `x-forwarded-for` entry).
- An attempt is counted before the account lookup at sign-in, and before the comparison in both places. An attempt refused by the source limit does not count towards the overall limit.
- A source where the password was accepted is known for 30 days, renewed on each success. The overall limit does not apply to it; its own limit of 10 does. Each success also clears the source counters.
- Records live in `auth_rate_limits` with `_id` equal to `key`. Keys hold sha256 codes of the address (A to Z folded), account id and IP, never the values.
- If the store cannot be used, the same limits apply with a counter in each server instance, and the operation and error name are logged. The next attempt tries the store again.
- `authorize` does one lookup and one bcrypt comparison for every counted attempt. A wrong password, an unknown address and an account without a password give the same reply. At the limit it throws `TooManyAttemptsError` (`code = "too_many_attempts"`), for known and unknown addresses alike.

## Public report cards (`/u/<slug>`)
- `/u/<slug>` and `/u/<slug>/opengraph-image` are public (no login) and `noindex`. They are rate limited per IP (page 60/min, image 120/min; hashed keys `reportcard:page:` and `reportcard:og:` via `consumeAuthLimit`, fail closed).
- Cards are opt-in snapshots in the `reportCards` collection (one per user). The verdict is recomputed server-side on share. Public reads use a projection that excludes `_id` and `userId`; email, answers, questions and CV text are never stored on the card. Details the owner clears are removed from the card on save.
- Slugs are a name prefix plus a random base32 suffix. The prefix follows the chosen name format, and `slugNameFormat` stores the format it was built from (missing on older cards, read as `full`; owner and server only). The link stays the same across re-shares while it shows no more of the name than the chosen format (`slugShowsMoreThan` in `lib/reportCard/link.ts`).
- When the chosen format needs a new link, nothing is saved until the owner confirms (`acceptLinkChange`). The link and the card then change in one conditional write; the earlier link returns 404 and does not forward. A card is served only when its link fits its name format. A profile name in the form of an email address is shown as the default name.
- Every image response sends `Cache-Control: private, no-store` and `X-Robots-Tag: noindex`. Image URLs carry `?v=<updatedAt>`, so previews can refresh after a save; the image always shows the current card for any `v`. Copies held by other sites cannot be recalled.
- Stopping sharing sets `active:false` (the page then 404s). The card is deleted when a waiting account is replaced in `lib/account/googleAccount.ts`; any future delete-account feature must call `deleteReportCardForUser`.
- `robots.txt` is unchanged on purpose: disallowing `/u/` would stop crawlers from reading `noindex`, and link-preview bots need access.

## Email provider
- `lib/email.ts` uses Resend (`RESEND_API_KEY`, sender `EMAIL_FROM_RESEND` falling back to `EMAIL_FROM`) or Gmail SMTP (`EMAIL_FROM`). No default sender address. Logs carry only provider, status and message id, never keys, passwords or recipients.

## Audio transcription

`/api/audio/transcribe` sends the uploaded recording to OpenAI's hosted API. It requires a session, rejects uploads over 4 MiB or 300 seconds (before the daily AI limit is charged), and returns generic errors. Audio, transcripts, file names and the API key are never logged, and upstream error text is not logged or returned to the client.
