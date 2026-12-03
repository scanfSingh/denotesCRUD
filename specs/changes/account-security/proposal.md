# Proposal: account-security

## Problem Statement
Day 2 of specs/LAUNCH_PLAN.md. Four account/transport weaknesses remain before launch, two of them recorded as follow-ups in SECURITY_NOTES.md:
1. `authorize` in `lib/auth.ts` lets an unverified password account sign in, so anyone can register with someone else's email and use it.
2. When the real owner later signs in with Google, the `signIn` callback merges into that unverified (possibly squatted) account, marks it verified, and leaves the squatter's password working and the squatter's data attached.
3. No Content-Security-Policy or other security headers are set (`next.config.js` has no `headers()`, there is no middleware).
4. `lib/email.ts` only sends through Gmail SMTP and hard-codes a personal Gmail address as the default sender.

## Goals
- Password sign-in only succeeds for `emailVerified === true`; unverified users get a clear message and a rate-limited, non-enumerating "Resend verification email" action.
- A Google sign-in never lands on, or inherits anything from, an unverified password account.
- Enforcing CSP plus nosniff, Referrer-Policy and Permissions-Policy on all responses, without breaking existing pages (Google sign-in, fonts, Vercel Analytics, RAG chat, audio notes, mock-interview TTS).
- Email goes through Resend (REST, fetch) when `RESEND_API_KEY` is set, else through the existing Gmail transport, unchanged. No default sender address in code.

## Non-Goals
- Nonce-based CSP (see design.md for the justified `'unsafe-inline'`).
- Deleting or migrating the orphaned data of a displaced squatter account.
- Revoking already-issued JWT sessions.
- Email change, MFA, CAPTCHA, or rate limiting of login attempts or registration.
- Adding the Resend SDK.

## Acceptance Criteria
- [ ] Credentials sign-in with a correct password for a user whose `emailVerified` is not `true` (false, missing) does not create a session and the login page shows "Please verify your email first".
- [ ] Credentials sign-in with a wrong password, unknown email, or password-less (Google) account still returns the generic "Invalid email or password" and does not reveal the unverified state.
- [ ] Credentials sign-in with a correct password and `emailVerified: true` still succeeds.
- [ ] The login page shows a "Resend verification email" button when sign-in fails because of an unverified email, and it calls `resendVerificationEmail` with the entered email.
- [ ] `resendVerificationEmail` returns the same generic success result whether the email is unknown, already verified, or unverified (and sends and rotates the token only for the unverified account).
- [ ] `resendVerificationEmail` is rate limited per email and per IP; once a limit is hit it returns a generic "try again later" result and sends nothing. Counters are stored hashed (no raw email).
- [ ] An unverified user can still verify through `/api/auth/verify-email?token=...` and then sign in with their password.
- [ ] Google sign-in with an email matching an existing verified account still links to it (same `_id`, existing data kept).
- [ ] Google sign-in with an email matching an existing password account that is unverified creates a fresh verified Google user with a new `_id`; the old unverified user document (password, tokens, isAdmin) is removed, its password-reset tokens are removed, and the session's `user.id` is the new id, never the squatter's.
- [ ] A Google sign-in for a brand-new email still creates a verified Google user.
- [ ] All responses from `next.config.js` `headers()` carry `Content-Security-Policy` containing `default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, and allowances for Google sign-in (`form-action`), Google profile images, Hugging Face + jsDelivr (Kokoro TTS model and wasm), `worker-src 'self' blob:`, `media-src 'self' blob: data:`, and `connect-src 'self'` plus Vercel Insights.
- [ ] Responses also carry `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy` with `microphone=(self)` and camera allowed for self (mock interview video).
- [ ] `unsafe-eval` appears in the CSP only when `NODE_ENV !== "production"`.
- [ ] With `RESEND_API_KEY` set, `sendEmail` POSTs to `https://api.resend.com/emails` with a Bearer key, from/to/subject/html/text, and returns true on 2xx and false otherwise; nodemailer is not used.
- [ ] Without `RESEND_API_KEY`, `sendEmail` uses the nodemailer Gmail transport exactly as before.
- [ ] With no `EMAIL_FROM` set (Gmail path) `sendEmail` returns false, logs a clear configuration error, and never uses a built-in address. The string `scanfvaibhav@gmail.com` no longer appears in non-test source.
- [ ] Resend sender is `EMAIL_FROM_RESEND`, falling back to `EMAIL_FROM`; if neither is set, `sendEmail` returns false with a clear error.
- [ ] No log line from `lib/email.ts` contains the API key, password, or a recipient address (including on Resend error responses).
- [ ] QUICK_START.md documents Resend setup (account, DNS verification of denotes.co.in, `RESEND_API_KEY`, `EMAIL_FROM_RESEND`, Gmail fallback).
- [ ] SECURITY_NOTES.md marks both auth follow-ups and the CSP follow-up resolved; the project skill env list names `RESEND_API_KEY` and `EMAIL_FROM_RESEND`; LAUNCH_PLAN.md Day 2 status is `done`.

## Background
- `lib/auth.ts`: `authorize` checks only the bcrypt password and returns `emailVerified: user.emailVerified || false`; `signIn` callback for Google finds the user by exact email, sets provider fields and `emailVerified: true` on any existing document, keeping its `_id`, password and data.
- `app/actions.ts`: `registerUser` creates `emailVerified: false` users with a 24h `verificationToken`; `resendVerificationEmail(email)` currently reveals "User not found" / "Email is already verified" and is unthrottled. `app/login/page.tsx` already has a `showResendVerification` state, but it is only set for expired-token links, and credential failures always show "Invalid email or password".
- `app/api/auth/verify-email/route.ts` verifies by token and is unaffected.
- Existing counters pattern: `lib/aiLimits/store.ts` (Mongo atomic upsert increment, unique index, TTL index) is reused as the model for the auth rate limiter.
- Third-party origins actually used: Google OAuth redirect and `lh3.googleusercontent.com` profile images; Google Fonts via `next/font/google` (self-hosted at build, so `'self'`); `@vercel/analytics` (script `/_vercel/insights/script.js`, beacons to Vercel); `kokoro-js` in a module Worker (`lib/interview/tts.ts`) loading its model from huggingface.co and onnxruntime wasm from cdn.jsdelivr.net, with `getUserMedia` for the interview camera (`lib/interview/useInterviewMedia.ts`) and audio notes recording (`app/audio-notes/page.tsx`). RAG chat widget and all AI providers (Gemini, Groq, Upstash, OpenAI) are called server-side via `/api/*`, so browser `connect-src` stays `'self'`.
- Tiptap images may be base64 `data:` URIs or arbitrary http(s) URLs (see SECURITY_NOTES.md), so `img-src` must allow `https:` and `data:`.
