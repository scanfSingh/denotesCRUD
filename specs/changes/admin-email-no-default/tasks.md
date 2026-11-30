# Tasks: admin-email-no-default

## Implementation Checklist
- [x] 1. Create `lib/admin/adminEmails.ts`: `getAdminEmails()` (read env lazily, split on comma, trim, lowercase, drop entries without "@", dedupe), `isAdminEmail(email: unknown)` (string check, trim + lowercase, membership), `isEnvAdminUser(user)` (`isAdminEmail(user.email) && user.emailVerified === true`), `adminEmailQuery()` returning anchored regex-escaped case-insensitive `RegExp[]`.
- [x] 2. Create `lib/admin/__tests__/adminEmails.test.ts` (see test.md rows 1-5).
- [x] 3. `app/actions.ts`: delete `ADMIN_EMAILS` and its comment; import the helper.
- [x] 4. `app/actions.ts` `isCurrentUserAdmin`: use `isEnvAdminUser(user) || user.isAdmin === true`.
- [x] 5. `app/actions.ts` `isCurrentUserAdmin`: add the once-per-process no-admin warning (empty list, non-admin user, `countDocuments({isAdmin:true}) === 0`, fixed message, no emails, errors swallowed).
- [x] 6. `app/actions.ts` `getAllUsersForAdmin`: derive `isEnvAdmin` once via `isEnvAdminUser(user)`, use for both fields.
- [x] 7. `app/actions.ts` `getAdminStats` `recentUsers`: same derivation.
- [x] 8. `app/actions.ts` `setUserAdmin`: env refusal via `isEnvAdminUser(targetUser)`; last-admin query `$or: [{isAdmin:true}, {email:{$in: adminEmailQuery()}, emailVerified:true}]`, email clause omitted when the list is empty. Update the comment above the function.
- [x] 9. Update `app/__tests__/actions.admin.test.ts` for per-test env and the regex `$in`; add cases from test.md rows 6-14 (new file `actions.admin-email.test.ts` is acceptable).
- [x] 10. QUICK_START.md: "Admin access" section (comma list, no default, verified email required, bootstrap via ADMIN_EMAIL or `isAdmin: true` in Mongo, no secrets or real emails in examples).
- [x] 11. SECURITY_NOTES.md: "Admin by email" section (no default, case-insensitive, DB admins unaffected, env admin requires `emailVerified: true`; follow-up: credentials login does not check `emailVerified` in general).
- [x] 11a. SECURITY_NOTES.md follow-ups: add one line next to the credentials-login `emailVerified` follow-up: an unverified credentials account squatting the admin address becomes admin when the real owner signs in with Google (account gets marked verified) and the squatter's password still works; not fixed in this change.
- [x] 12. RAG_CHAT_SETUP.md line 124 and `.claude/skills/denotes-project/SKILL.md` env list: replace the `ADMIN_EMAILS` reference, add `ADMIN_EMAIL`.
- [x] 13. Run `npx tsc --noEmit`, `npm test`, `npm run build`.

## Notes
- The projection of any `findOne` used for the admin check must include `emailVerified` (current code fetches the whole doc).
- Order: helper (1-2) before actions (3-8), tests (9), docs last.
- Existing `actions.admin.test.ts` requires the module after setting env at top; with a lazy helper that is no longer needed, but keep mocks intact.
- Do not log `user.email` in the warning or anywhere new. Do not hard-code any address as a default, including in docs examples (use `you@yourdomain.com`).
