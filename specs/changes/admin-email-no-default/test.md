# Test Plan: admin-email-no-default

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Unset/empty/whitespace/"," /no-"@" gives empty list | `getAdminEmails()` returns `[]` for undefined, "", "  ", ",", ",,", "nope", and `isAdminEmail("admin@example.com")` is false | lib/admin/__tests__/adminEmails.test.ts | none (set process.env per test) |
| 2 | Single address and comma list, trim + lowercase | `" A@x.com , b@y.com "` yields `["a@x.com","b@y.com"]`; invalid entries mixed in are dropped; duplicates removed | lib/admin/__tests__/adminEmails.test.ts | none |
| 3 | Case-insensitive matching | `isAdminEmail("Boss@Env-Admin.com")` true when env is lowercase, and vice versa; non-string/undefined is false | lib/admin/__tests__/adminEmails.test.ts | none |
| 4 | Lazy read | change `process.env.ADMIN_EMAIL` between calls and results change without module reload | lib/admin/__tests__/adminEmails.test.ts | none |
| 5 | Query regexes | `adminEmailQuery()` regexes match case variants exactly, escape "." and "+", do not match `xa@x.com` or `a@x.com.evil` | lib/admin/__tests__/adminEmails.test.ts | none |
| 6 | Unset env: admin@example.com not admin | `isCurrentUserAdmin()` false for user `admin@example.com` without isAdmin | app/__tests__/actions.admin-email.test.ts | @/lib/mongodb, @/lib/auth (getCurrentUserId) |
| 7 | Env admin, single + list, mixed-case stored email | `isCurrentUserAdmin()` true for matching users, false for others | app/__tests__/actions.admin-email.test.ts | mongodb, auth |
| 8 | DB admin unaffected | `isCurrentUserAdmin()` true for `isAdmin: true` user with env unset | app/__tests__/actions.admin-email.test.ts | mongodb, auth |
| 9 | isEnvAdmin reflects env | `getAllUsersForAdmin` and `getAdminStats.recentUsers`: isEnvAdmin true only for env match (any case); env unset gives false for all while DB admin keeps `isAdmin` true | app/__tests__/actions.admin.test.ts | mongodb, auth |
| 10 | setUserAdmin env refusal | removing an env admin (mixed-case stored) returns the ADMIN_EMAIL error and does not call updateOne; with env unset the same user is a normal member and removal proceeds when other admins exist | app/__tests__/actions.admin.test.ts | mongodb, auth |
| 11 | Last-admin count query | `countDocuments` called with `$or: [{isAdmin:true},{email:{$in:[regex...]}}]` when env set; only `{isAdmin:true}` clause (no email clause) when env unset; removing the only DB admin refused when count is 0 | app/__tests__/actions.admin.test.ts | mongodb, auth |
| 12 | One-time warning | env unset + no DB admin + non-admin caller: `logger.warn` (or console.warn spy) called once across two calls; not called when a DB admin exists or env is set | app/__tests__/actions.admin-email.test.ts | mongodb, auth, `jest.isolateModules` for the once-flag |
| 13 | No emails in logs | spy on console.warn/error/log across the unset-env scenarios; no output contains `@` of any test email | app/__tests__/actions.admin-email.test.ts | console spies |
| 14 | Docs updated | QUICK_START.md and SECURITY_NOTES.md mention `ADMIN_EMAIL`, comma list, "no default" and `isAdmin`; SECURITY_NOTES.md follow-ups mention both the credentials-login `emailVerified` gap and the Google-signin squatter case; SKILL.md env list contains `ADMIN_EMAIL`; no doc or source file contains the string `admin@example.com` as a default (fixture in email-privacy test excepted) | app/__tests__/admin-email-docs.test.ts (pattern as job-ready-docs.test.ts) | fs only |
| 15 | Unverified env-matching account is not admin | `isCurrentUserAdmin()` false for matching email with `emailVerified` false, missing, or "true" string; true with `emailVerified: true`; DB admin (`isAdmin: true`) true even when unverified | app/__tests__/actions.admin-email.test.ts | mongodb, auth |
| 16 | Google sign-in with the admin address is admin | user doc shaped like lib/auth.ts Google insert (`provider: "google"`, `emailVerified: true`) is admin; plus a lib/auth test (or existing one) asserting the Google signIn path inserts `emailVerified: true` and sets it on an existing unverified user | app/__tests__/actions.admin-email.test.ts, lib/__tests__/auth.google-verified.test.ts | mongodb, auth |
| 17 | isEnvAdmin and refusal respect verification | unverified env-matching user: `isEnvAdmin` false in getAllUsersForAdmin and getAdminStats.recentUsers; setUserAdmin(false) does not return the ADMIN_EMAIL error; verified one does | app/__tests__/actions.admin.test.ts | mongodb, auth |
| 18 | Last-admin query requires verified | `countDocuments` `$or` email branch contains `emailVerified: true`; an unverified env-matching user does not count (mock count 0 gives "last admin" refusal) | app/__tests__/actions.admin.test.ts | mongodb, auth |

## Notes
- Existing tests that set `ADMIN_EMAIL` at file top (actions.admin.test.ts) must still pass after switching to the lazy helper; restore env in `afterEach`.
- Every criterion is unit-testable; no visual gaps. Credentials login not checking `emailVerified` in general is a documented follow-up, not tested.
