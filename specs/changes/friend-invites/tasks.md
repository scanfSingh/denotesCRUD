# Tasks: friend-invites (OUTLINE)

To be expanded into atomic tasks once `friends-email-masking` is signed off. Expected order:
- [ ] Add the `social.invites` flag and document it in FEATURE_FLAGS.md.
- [ ] Token helpers in `lib/invites/token.ts`.
- [ ] `sendFriendInviteEmail` in `lib/email.ts`.
- [ ] `app/invite-actions.ts` (create email invite, create link, list, revoke, redeem).
- [ ] Wire redemption into register and verify-email and into Google `signIn`.
- [ ] `app/invite/[token]/page.tsx` landing route.
- [ ] "Invite them" panel and pending invites on `app/friends/page.tsx`.
- [ ] Tests (see test.md).
