# Proposal: friend-invites (OUTLINE, not yet fully specified)

Status: outline only. Split from `friends-email-masking`, which must ship first. Before implementation, expand this outline into a full spec. Branch: `feature/friend-invites`, created from `main` after the masking change merges.

## Problem Statement
When a Friends search finds no matching user, the searcher is stuck. They should be able to invite that person by email or by a shareable link. When the invitee joins, the two should be connected.

## Goals
- When a search returns no results, the Friends screen shows "Invite them" with two options: send an email invite (the user types the address) and copy a personal invite link.
- An invitee who signs up (email/password with verification, or Google) through the link, or with the invited email, is connected to the inviter.
- Invites are safe against abuse and never expose another user's full email.

## Non-Goals
- Email masking (see `friends-email-masking`).
- Bulk or contacts-import invites, referral rewards, invite analytics.
- Phone or SMS invites.

## Acceptance Criteria (draft)
- [ ] Zero search results show an "Invite them" panel, behind the `social.invites` flag, with "Send email invite" and "Copy invite link".
- [ ] Email invite validates the address, sends through a new `sendFriendInviteEmail` helper in `lib/email.ts`, and escapes all user text with `escapeHtml` (per `sanitize-user-html-xss`).
- [ ] If the address belongs to an existing user, no invite email is sent. The inviter sees "They're already on Denotes, friend request sent" (or "already friends" / "request already pending"), with no email and no masked email revealed. A friend request is created through the same rules as `sendFriendRequest`.
- [ ] Repeated invites to the same email by the same inviter are deduped (no second email, shows "already invited"). A per-inviter cap of 10 new invites per rolling 24 hours returns a clear error.
- [ ] The inviter can see their pending invites and revoke one. A revoked, expired or used token is rejected.
- [ ] `/invite/[token]` validates the token. A valid token redirects to `/login?invite=<token>` (sign-up context, with the inviter's display name shown). An invalid, expired or revoked token shows a friendly message with a link to sign up normally.
- [ ] Email/password sign-up with a valid invite token, or with the invited email, creates a pending friend request from the inviter to the new user after the email is verified. Google sign-in does the same on first sign-in. The invitee accepts it on the Friends screen. There is no silent auto-friending.
- [ ] No log line contains an invitee email or token.

## Background
Exploration notes: `lib/auth.ts` `callbacks.signIn` creates Google users and marks them verified. Registration is the register action in `app/actions.ts`, followed by `app/api/auth/verify-email/route.ts`. `app/login/page.tsx` reads `searchParams`. `lib/featureFlags.ts` has `social.friends`. Friend requests live in the `friendRequests` collection.
