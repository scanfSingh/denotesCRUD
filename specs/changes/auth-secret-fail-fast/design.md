# Design: auth-secret-fail-fast

## Approach
Add `lib/security/authSecret.ts` as the single place that reads `AUTH_SECRET` / `NEXTAUTH_SECRET`. It exposes `getConfiguredAuthSecret()` (raw env read, no fallback, returns `string | undefined`; `AUTH_SECRET` first, matching next-auth) and `getAuthSecret()` (validated, throws in production, dev fallback elsewhere). Resolution is lazy: `lib/auth.ts` stops putting `secret` in the static `authOptions` and instead builds the config through `getAuthConfig()`, passed to `NextAuth(() => getAuthConfig())` in both `lib/auth.ts` and the route. next-auth v5 beta.30 evaluates a function config per request (`node_modules/next-auth/index.js`), so a missing production secret fails the auth request with a clear error and never fails module import or `next build`.

Decisions:
- Production = `NODE_ENV === "production"` at runtime. Vercel Preview deployments also run with NODE_ENV=production, so previews need a secret too (documented: set it for Production and Preview). `VERCEL_ENV` is not needed for the decision. `next build` is not "request time", so it is unaffected.
- Dev/test (`NODE_ENV` of `development` or `test`, or unset): if no secret, return a dev-only constant and `console.warn` once per process (module-level flag). Chosen over requiring it, to keep `npm run dev` and Jest frictionless. Never used when NODE_ENV=production.
- Strength: in production, reject (throw) a value equal to the old default or a known placeholder (case-insensitive list: `your-secret-key-change-in-production`, `your-secret-key-here`, `changeme`, `change-me`, `secret`, `password`, and the dev fallback itself); warn once (not throw) if shorter than 32 characters, to avoid locking out existing deployments with short but unique secrets. Errors and warnings never include the value, only its length for the warning.
- Single source: `getInviteSecret()` becomes `process.env.INVITE_TOKEN_SECRET || getConfiguredAuthSecret()`, throwing `"Invite secret is not configured"` if neither is set (unchanged). Side effect: it now also accepts `AUTH_SECRET`; noted as a benign widening.
- `authOptions` stays exported (without `secret`) for existing imports; `getAuthConfig()` returns `{ ...authOptions, secret: getAuthSecret() }`.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/security/authSecret.ts | add | `getConfiguredAuthSecret`, `getAuthSecret`, `isPlaceholderSecret`, `__resetAuthSecretWarningsForTests` |
| lib/auth.ts | modify | remove default secret from `authOptions`; add `getAuthConfig()`; `NextAuth(() => getAuthConfig())` |
| app/api/auth/[...nextauth]/route.ts | modify | `NextAuth(() => getAuthConfig())` |
| lib/invites/token.ts | modify | `getInviteSecret` uses `getConfiguredAuthSecret` |
| lib/security/__tests__/authSecret.test.ts | add | helper tests |
| lib/__tests__/auth.secret.test.ts | add | import-time and config tests |
| lib/invites/__tests__/token.test.ts | modify | add `AUTH_SECRET` case |
| QUICK_START.md | modify | "Auth secret" section |
| GOOGLE_AUTH_SETUP.md | modify | line 56 placeholder note, link to QUICK_START |
| SECURITY_NOTES.md | modify | short "Auth secret" policy section |
| INVITES_SETUP.md | modify | fallback now `NEXTAUTH_SECRET` or `AUTH_SECRET` |
| .claude/skills/denotes-project/SKILL.md | modify | env list: mention `AUTH_SECRET` |

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `/api/auth/[...nextauth]` | n/a (auth endpoint) | unchanged | unchanged; in production without a valid secret the request errors (logged via `logError`, existing try/catch) |
| `auth()` (lib/auth.ts) | n/a | unchanged | in production without a valid secret throws the configuration error on use |

## UI
None.

## Feature Flag / Env
No feature flag (security fix, must not be switchable off). Env: `NEXTAUTH_SECRET` (existing) or `AUTH_SECRET` (new accepted alias); generate with `openssl rand -base64 32`; set in Vercel for Production and Preview. No new hard-coded values. `RAG_INGEST_SECRET` untouched.
