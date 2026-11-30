# Design: admin-email-no-default

## Approach
Add `lib/admin/adminEmails.ts` with pure functions that read `process.env.ADMIN_EMAIL` on every call (lazy, so tests can change env). `app/actions.ts` drops the module-level `ADMIN_EMAILS` constant and uses the helper at all five sites.

Decisions (recorded):
- **List accepted: yes.** Comma-separated, split, trimmed, lowercased, entries without "@" dropped, duplicates removed. `undefined`, "", whitespace, "," all give `[]`. No default address.
- **Case-insensitive matching without a migration.** Stored emails are not normalised (registerUser stores `email.trim()`), and changing registration/login is out of scope. In JS, compare `email.trim().toLowerCase()` against the list. For the Mongo last-admin count, use `email: { $in: [/^escaped$/i, ...] }` (anchored, regex-escaped, case-insensitive) rather than a normalised stored field. Regexes in `$in` are supported by MongoDB; the users collection is small and the query already scans `isAdmin`. When the list is empty, omit the email clause entirely (an empty `$in` is valid but pointless), leaving `{ isAdmin: true }`.
- **Verified email required (env admin only).** Add `isEnvAdminUser(user)` to the helper: `isAdminEmail(user.email) && user.emailVerified === true`. Strict `=== true` matches getAdminStats' own definition of verified. Google users already store `emailVerified: true` (new: lib/auth.ts:114; existing: set at sign-in, 132-135), so Google sign-in with the admin address works without touching lib/auth.ts; `provider` is rejected as a marker because existing credentials users get it set on Google sign-in. `isAdmin: true` DB admins ignore verification. Follow-up (not done): credentials login does not check `emailVerified` generally.
- **Non-string emails** (missing `user.email`) are never admin.
- **Bootstrap** (documented): set `ADMIN_EMAIL` to your own address in the deployment env (then register/sign in with it), or set `isAdmin: true` on a user document in Mongo (`db.users.updateOne({ email: "<you>" }, { $set: { isAdmin: true } })`). After the first admin exists, further admins are granted from the admin console, and `ADMIN_EMAIL` can be removed.
- **Startup warning:** in `isCurrentUserAdmin`, when the checked user is not admin and the env list is empty, run once per process `countDocuments({ isAdmin: true })`; if 0, `logger.warn` a fixed message ("No admin exists: set ADMIN_EMAIL or isAdmin in the users collection"). Guard with a module flag set before the query so it runs at most once; failures are swallowed. No emails or ids in the message or context.
- **No feature flag**, security fix always-on (see proposal).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/admin/adminEmails.ts | create | `getAdminEmails()`, `isAdminEmail(email)`, `isEnvAdminUser(user)`, `adminEmailQuery()` (regex array for `$in`), `warnIfNoAdminConfigured(hasDbAdmin)` helper or equivalent |
| lib/admin/__tests__/adminEmails.test.ts | create | pure helper tests |
| app/actions.ts | modify | remove `ADMIN_EMAILS`; use helper in isCurrentUserAdmin, getAllUsersForAdmin, getAdminStats, setUserAdmin; add one-time warning |
| app/__tests__/actions.admin.test.ts | modify | currently sets env at file top and notes ADMIN_EMAILS computed at import; switch to per-test env, update the `$in` expectation (regex array), add new cases |
| app/__tests__/actions.admin-email.test.ts | create (optional split) | unset-env, `admin@example.com`, mixed-case, DB admin, log checks |
| QUICK_START.md | modify | new "Admin access" section |
| SECURITY_NOTES.md | modify | new "Admin by email" section |
| RAG_CHAT_SETUP.md | modify | line 124: point to `ADMIN_EMAIL` / admin access instead of `ADMIN_EMAILS` in actions.ts |
| .claude/skills/denotes-project/SKILL.md | modify | add `ADMIN_EMAIL` to env list |
| EMAIL_SETUP.md | no change | has no admin content; mentioned for completeness (reviewed, nothing to update) |
| app/admin/components/UserDetailsPanel.tsx, lib/auth.ts | no change | reviewed; no use of the list; Google users already stored verified. No middleware.ts exists |

## Data Model
None. Stored emails are not changed or migrated.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| isCurrentUserAdmin | session | none | boolean; admin iff `isEnvAdminUser(user)` or `user.isAdmin === true` |
| getAllUsersForAdmin / getAdminStats | admin | unchanged | `isEnvAdmin = isEnvAdminUser(user)`; `isAdmin = isEnvAdmin or isAdmin===true` |
| setUserAdmin | admin | unchanged | unchanged strings; env refusal uses `isEnvAdminUser(targetUser)`; last-admin count uses `$or: [{isAdmin:true}, {email:{$in: regexes}, emailVerified:true}]` (email clause only when list non-empty) |

No signature or error-string changes.

## UI
None.

## Feature Flag / Env
No flag (security fix). `ADMIN_EMAIL` is existing, now documented: one address or comma list, no default, unset means no env admins. Documented in QUICK_START.md and SECURITY_NOTES.md.
