# Tasks: friend-admin-id-case

## Implementation Checklist
- [x] 1. `lib/friends/requests.ts`: lowercase both ids at the top of `createPendingFriendRequest`.
- [x] 2. `app/actions.ts`: lowercase `toUserId` in `sendFriendRequest` before the self check.
- [x] 3. `app/actions.ts`: lowercase the target and caller ids in `setUserAdmin`.
- [x] 4. `lib/friends/__tests__/requests.test.ts`: add the helper cases in `test.md`.
- [x] 5. `app/__tests__/actions.sendFriendRequest.test.ts`: add the action and cleanup cases.
- [x] 6. `app/__tests__/actions.admin.test.ts`: fix the `isValid` mock and add the admin cases.
- [x] 7. `scripts/report-self-friendships.js`: add the read-only report.
- [x] 8. `scripts/__tests__/report-self-friendships.test.ts`: add tests.
- [x] 9. `package.json`: add `friends:self`.
- [x] 10. `app/actions.ts`: in `acceptFriendRequest`, refuse a request whose `from` and `to` are the same user, before any write.
- [x] 11. `app/__tests__/actions.sendFriendRequest.test.ts`: test that accepting a stored self request is refused and the row stays `pending`, and that accepting another user's request still succeeds.
- [x] 12. Docs: `QUICK_START.md` (next to "Topics linked to themselves"), `.claude/skills/denotes-project/SKILL.md`.

## Notes
- Run `npm test`, `npx tsc --noEmit` and `npm run build`. No Java files change.
- Do not add a self check to `removeFriend` or `rejectFriendRequest`.
- Tests mock Mongo. Do not run the report against a real database from tests or during implementation.
- Do not edit `feature/java-social-slice`.
