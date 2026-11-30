# Test Plan: auth-secret-fail-fast

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Old default not a runtime fallback | in production the old default value throws; source of `lib/auth.ts` does not contain the literal | lib/security/__tests__/authSecret.test.ts, lib/__tests__/auth.secret.test.ts | none (read file with fs for the literal check) |
| 2 | Production, secret missing | `getAuthSecret()` throws; message mentions NEXTAUTH_SECRET, AUTH_SECRET, `openssl rand -base64 32` | lib/security/__tests__/authSecret.test.ts | env stubbing |
| 3 | AUTH_SECRET alone / precedence | resolves to AUTH_SECRET; AUTH_SECRET wins over NEXTAUTH_SECRET; NEXTAUTH_SECRET alone works | lib/security/__tests__/authSecret.test.ts | env stubbing |
| 4 | Placeholder rejected in production | each placeholder throws; error text and console output never contain the value | lib/security/__tests__/authSecret.test.ts | spy on console.warn/error/log |
| 5 | Short secret warns in production | 31-char value returned with exactly one warning (second call: none); 32-char value no warning; warning lacks the value | lib/security/__tests__/authSecret.test.ts | console.warn spy, reset helper |
| 6 | Dev/test fallback + one-time warning | NODE_ENV=development and test with no secret return a non-empty fallback, warn once across calls; fallback not returned in production | lib/security/__tests__/authSecret.test.ts | console.warn spy |
| 7 | Import does not throw without env | `jest.isolateModules` import of `@/lib/auth` with NODE_ENV=production and no secrets does not throw | lib/__tests__/auth.secret.test.ts | `@/lib/mongodb`, `next-auth` (capture the config function), providers, `@/lib/logger` |
| 8 | Request-time resolution | the function passed to `NextAuth` throws in production without secret and returns config with the secret when set | lib/__tests__/auth.secret.test.ts | `next-auth` mock capturing arg |
| 9 | getInviteSecret unchanged | INVITE_TOKEN_SECRET preferred; falls back to NEXTAUTH_SECRET or AUTH_SECRET; throws when none, including in development (no dev fallback) | lib/invites/__tests__/token.test.ts | env stubbing |
| 10 | Docs | n/a (reviewer reads docs) | n/a | n/a |

## Notes
- Criterion 10 is documentation and is not unit-testable; the reviewer checks it by reading QUICK_START.md, GOOGLE_AUTH_SETUP.md and SECURITY_NOTES.md.
- A real `next build` without env cannot be run in Jest; criterion 7 is the unit-level proxy, and the reviewer's `npm run build` run (with no auth env) is the end-to-end check.
- `process.env.NODE_ENV` is read-only in types; set it via `Object.defineProperty` or `jest.replaceProperty`, and restore env in `afterEach`.
