# Signoff: auth-secret-fail-fast

Generated: 2026-11-30
Branch: fix/auth-secret-fail-fast (uncommitted, base main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All 10 tasks ticked |
| 2 Spec conformance | pass | Combined result consistent: no duplicate or half-applied edits. Only extra file is FEATURE_FLAGS.md (one-phrase invite secret names fix, agrees with INVITES_SETUP.md) |
| 3 Acceptance criteria | pass | See below |
| 4 Safety and hygiene | pass | No secret in source or logs, no console.log, no .env edits; no new env vars beyond documented AUTH_SECRET alias |
| 5 Jest (full, auth env unset) | pass | 159 suites, 1950 tests passed; auth.invite, invite-actions, redeem unchanged and passing |
| 6 tsc and build | pass | `tsc --noEmit` exit 0; `npm run build` succeeded with AUTH_SECRET and NEXTAUTH_SECRET unset |

## Acceptance Criteria
- [x] Old default not a runtime fallback — only in placeholder set `lib/security/authSecret.ts:10`; repo grep finds no other use; asserted by `lib/__tests__/auth.secret.test.ts:72`
- [x] Production, missing secret throws naming both vars and openssl command — `authSecret.ts:37-42`; test `authSecret.test.ts` "throws an actionable error when missing"
- [x] AUTH_SECRET alone and precedence — `authSecret.ts:24`; test "resolves AUTH_SECRET, AUTH_SECRET wins..."
- [x] Placeholders rejected without echo — `authSecret.ts:43-48` (static message); `authSecret.test.ts` it.each placeholders
- [x] Short secret warns once, logs length only — `authSecret.ts:49-55`; test "warns once for a 31-char secret..."
- [x] Dev/test fallback with one warning per process — `authSecret.ts:59-68`; test "returns a fallback and warns once in development/test"
- [x] Import of lib/auth with no secret in production does not throw — `lib/auth.ts:189`; `auth.secret.test.ts:42`; real `next build` with env unset passes
- [x] Request-time resolution — `lib/auth.ts:184-189`, `app/api/auth/[...nextauth]/route.ts:7`; next-auth beta.30 `index.js:101-127` evaluates a function config per request for handlers, auth(), signIn, signOut, unstable_update and calls setEnvDefaults; `lib/index.js:39-75` does the same for auth(); tests `auth.secret.test.ts:49,56`
- [x] getInviteSecret — `lib/invites/token.ts:26`; tests `token.test.ts:99-114`
- [x] Docs — QUICK_START.md "Auth secret" (openssl, both names, Vercel Production and Preview), SECURITY_NOTES.md, GOOGLE_AUTH_SETUP.md:56-60, INVITES_SETUP.md, SKILL.md; all consistent

## Known issues
None blocking. Advisory notes:
- The placeholder test in `lib/security/__tests__/authSecret.test.ts` does not assert identical messages across placeholders (as the handoff described); it asserts no echo only for values longer than 8 chars, because "secret"/"password" occur in the static text. The short placeholders (`changeme`, `change-me`, `secret`, `password`) therefore have no echo assertion. Safe in practice, since the error text is a static string independent of the value (`authSecret.ts:43-48`), but asserting equal messages across placeholders would be stronger.
- Behaviour note: a placeholder in AUTH_SECRET fails even if NEXTAUTH_SECRET is valid, because AUTH_SECRET wins (matches next-auth).
- Providers and callbacks live in the shared static `authOptions`; the per-request config is a shallow copy, so the Google signIn invite redemption and jwt/session callbacks are unaffected.
