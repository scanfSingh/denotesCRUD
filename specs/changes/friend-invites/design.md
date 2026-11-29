# Design: friend-invites (OUTLINE)

## Decisions recorded
- **Data model:** new `invites` collection. Fields: `inviterId: ObjectId`, `type: "email" | "link"`, `tokenHash` (SHA-256 of the token; the raw token is never stored), `inviteeEmailHash` and `inviteeEmailLower` (email type only; the lowercased email is kept only so the inviter can see what they typed), `status: "pending" | "accepted" | "revoked" | "expired"`, `createdAt`, `expiresAt` (14 days), `acceptedBy?`. Indexes: unique `tokenHash`; `{inviterId, inviteeEmailHash}` for dedupe; `{inviterId, createdAt}` for rate limiting. Every query is scoped by `inviterId = current user`.
- **Token:** `crypto.randomBytes(32)` as base64url. Only the hash is stored. Expiry is checked server-side on each use. The link type is one reusable personal link per inviter (rotatable) that does not target an email. It still expires and can be revoked.
- **Signup with invite:** the result is a pending friend request from the inviter to the invitee, which the invitee accepts. The request is created only after the invitee's email is verified (for email/password: in the verify-email route) or on first Google sign-in (in `lib/auth.ts` `signIn`). The invite token is carried via `/login?invite=<token>`, then a short-lived httpOnly cookie, so it survives the verification email and the OAuth round-trip. For the email type, a match on the invited email also qualifies without a token. Duplicates reuse the `sendFriendRequest` rules.
- **Existing users:** the invite action looks the address up server-side. If found, it sends a friend request, sends no invite email, and returns a generic status (`already_on_denotes_request_sent`, `already_friends` or `already_pending`) with no email or masked email in the payload.
- **Abuse limits:** 10 new invites per inviter per rolling 24 hours (counted from `invites`), dedupe per `(inviterId, emailHash)` while pending, revoke action. Per-IP limits and CAPTCHA are out of scope.
- **Logging:** use `logError(scope, error, { userId })` only. No invitee email and no token in any log, error message or revalidate path.
- **Masking of pending invites:** the inviter's pending-invite list shows the email they typed (their own input). It is masked anyway (`maskEmail`) for consistency, because the shoulder-surfing risk is low but the cost is zero, and the full address is never needed after sending. This is a default and can be changed.
- **Landing route:** `app/invite/[token]/page.tsx` (server component) validates the token and redirects to `/login?invite=<token>&mode=signup`. For invalid, expired or revoked tokens it renders a message with a link to `/login`.
- **Flag:** new `social.invites` in `lib/featureFlags.ts` using `process.env.NEXT_PUBLIC_FF_INVITES !== "false"`, documented in FEATURE_FLAGS.md. It gates the UI, the actions and the landing route. The masking change has no flag.

## Impacted Files (outline)
| File | Change |
| ---- | ------ |
| lib/featureFlags.ts, FEATURE_FLAGS.md | add `social.invites` |
| lib/invites/token.ts | add: generate, hash, expiry helpers |
| lib/email.ts | add `sendFriendInviteEmail` (escapes all user text) |
| app/invite-actions.ts | add: `createEmailInvite`, `createInviteLink`, `listMyInvites`, `revokeInvite`, `redeemInvite` |
| app/invite/[token]/page.tsx | add landing route |
| app/friends/page.tsx | "Invite them" panel on empty search; pending invites list |
| app/login/page.tsx, app/actions.ts (register), app/api/auth/verify-email/route.ts, lib/auth.ts | carry and redeem the invite on signup, verify and Google sign-in |

## Open items to resolve when expanding
- Cookie vs query param for carrying the token through Google OAuth.
- Whether the link-type invite is single-use or reusable.
- Wording for expired tokens.
