# Proposal: auth-secret-fail-fast

## Problem Statement
`lib/auth.ts:30` sets `secret: process.env.NEXTAUTH_SECRET || "your-secret-key-change-in-production"`. If the secret is missing in production, the app silently signs session JWTs with a string that is public in the repo, so anyone can forge a session token for any user. The app must refuse to run auth without a real secret in production.

## Goals
- Never use a hard-coded secret in production (including Vercel preview deployments).
- Accept `NEXTAUTH_SECRET` or `AUTH_SECRET` (next-auth v5 resolves both, `AUTH_SECRET` first).
- Fail fast with a clear, actionable error that never contains the secret value.
- Keep `next build`, the Jest suite and local `npm run dev` working without real secrets.
- One shared helper for secret resolution, also used by `getInviteSecret` (invite behaviour unchanged).
- Document how to generate and set the secret.

## Non-Goals
- Changing `RAG_INGEST_SECRET` handling (`app/api/rag/ingest/route.ts` already returns an error when unset and has no default).
- Rotating existing secrets or invalidating sessions.
- Email verification / password reset token redesign (they do not read the auth secret; verified by grep: only `lib/auth.ts` and `lib/invites/token.ts` read it).
- Adding a feature flag: this is a security fix and must not be switchable off.

## Acceptance Criteria
- [ ] The string `your-secret-key-change-in-production` is no longer used as a runtime fallback in production code paths; it appears only as a rejected placeholder constant in the helper.
- [ ] With `NODE_ENV=production` and neither `NEXTAUTH_SECRET` nor `AUTH_SECRET` set, resolving the auth secret throws an error naming both variables and `openssl rand -base64 32`; the message contains no secret value.
- [ ] With `NODE_ENV=production` and only `AUTH_SECRET` set, the secret resolves to that value; `AUTH_SECRET` wins when both are set (matches next-auth).
- [ ] With `NODE_ENV=production`, a secret equal to the old default or a known placeholder (`your-secret-key-here`, `changeme`, `secret`, etc.) is rejected with an error that does not echo the value.
- [ ] With `NODE_ENV=production`, a non-placeholder secret shorter than 32 characters is accepted but logs one warning (no value logged).
- [ ] With `NODE_ENV=development` or `test` and no secret, a dev-only fallback is returned and one loud warning is logged once per process.
- [ ] Importing `lib/auth.ts` with no secret env and `NODE_ENV=production` does not throw (so `next build` page-data collection succeeds without env).
- [ ] The secret is resolved at request time: `app/api/auth/[...nextauth]/route.ts` and `auth()` use a config function, so a missing production secret fails the auth request, not module load.
- [ ] `getInviteSecret()` still returns `INVITE_TOKEN_SECRET`, else the configured auth secret, else throws; it never returns the dev fallback or the old default.
- [ ] QUICK_START.md (or SECURITY_NOTES.md) documents `openssl rand -base64 32`, both variable names, and where to set it in Vercel (Project Settings > Environment Variables, Production and Preview). GOOGLE_AUTH_SETUP.md no longer suggests a placeholder-looking value without the warning.

## Background
- `lib/auth.ts` exports `authOptions` (object) and calls `NextAuth(authOptions)` at import; `app/api/auth/[...nextauth]/route.ts` calls `NextAuth(authOptions)` again. next-auth 5.0.0-beta.30 `setEnvDefaults` (`node_modules/next-auth/lib/env.js`) does `config.secret ??= AUTH_SECRET ?? NEXTAUTH_SECRET`, run at `NextAuth()` call time for an object config, but per request when the config is a function (`node_modules/next-auth/index.js`). So `secret: undefined` would already let next-auth read either variable, and a lazy config function lets us validate without import-time failure.
- `@auth/core` raises `MissingSecret` if no secret is present; the hard-coded default currently prevents that in production.
- `lib/invites/token.ts` `getInviteSecret()` reads `INVITE_TOKEN_SECRET || NEXTAUTH_SECRET` directly and throws if unset (does not read `AUTH_SECRET`).
- No `middleware.ts` exists. `lib/invites/cookie.ts` only uses `NODE_ENV` for the secure flag.
- `next build` runs with `NODE_ENV=production` and imports route modules to collect page data; Vercel preview builds may lack secrets, hence request-time resolution.
