# Tasks: auth-secret-fail-fast

## Implementation Checklist
- [x] Create `lib/security/authSecret.ts` with `getConfiguredAuthSecret()` (AUTH_SECRET then NEXTAUTH_SECRET, trimmed, empty treated as unset).
- [x] Add `getAuthSecret()`: production throws if missing or placeholder, warns once if under 32 chars; non-production returns dev fallback with a one-time warning; never logs or echoes the value.
- [x] Update `getInviteSecret()` in `lib/invites/token.ts` to use `getConfiguredAuthSecret()`.
- [x] In `lib/auth.ts` remove `secret` from `authOptions`, add exported `getAuthConfig()`, and use `NextAuth(() => getAuthConfig())`.
- [x] Update `app/api/auth/[...nextauth]/route.ts` to `NextAuth(() => getAuthConfig())`.
- [x] Add `lib/security/__tests__/authSecret.test.ts`.
- [x] Add `lib/__tests__/auth.secret.test.ts` (import without env does not throw; `getAuthConfig()` throws in production).
- [x] Extend `lib/invites/__tests__/token.test.ts` for `AUTH_SECRET` and "never returns dev fallback".
- [x] Check existing auth tests (`lib/__tests__/auth.invite.test.ts`, `app/__tests__/invite-actions.test.ts`, `lib/invites/__tests__/redeem.test.ts`) still pass.
- [x] Document in QUICK_START.md, GOOGLE_AUTH_SETUP.md, SECURITY_NOTES.md, INVITES_SETUP.md; update SKILL.md env list.

## Notes
- Do not read the secret at module top level anywhere; `next build` imports these modules with NODE_ENV=production and possibly no env.
- Verify `NextAuth(fn)` still type-checks with the `any`-typed callbacks (`npx tsc --noEmit`) and that `auth()` works in dev.
- Run `npm run build` with no auth env set to confirm the build passes.
