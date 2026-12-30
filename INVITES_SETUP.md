# Friend Invites Setup

Lets a user invite someone who is not on Denotes yet, either by email or with a personal invite link. When the invitee joins (or, if already a user, is reached), the two are connected by a normal **pending** friend request. Nothing is auto-accepted.

Behind the feature flag `NEXT_PUBLIC_FF_INVITES` (`social.invites`, default on). See FEATURE_FLAGS.md.

## Environment

| Variable | Required | Purpose |
|----------|----------|---------|
| `INVITE_TOKEN_SECRET` | optional | HMAC secret for personal-link tokens and invitee-address hashes. Falls back to `NEXTAUTH_SECRET` or `AUTH_SECRET`. |
| `NEXTAUTH_SECRET` / `AUTH_SECRET` | existing | Fallback secret (`AUTH_SECRET` wins if both are set). |
| `NEXTAUTH_URL` | existing | Base URL for invite links. |
| `EMAIL_FROM`, `EMAIL_PASSWORD` or `EMAIL_APP_PASSWORD` | existing | SMTP for email invites (see EMAIL_SETUP.md). |

If none of `INVITE_TOKEN_SECRET`, `NEXTAUTH_SECRET` or `AUTH_SECRET` is set, invites are unavailable. The development-only auth fallback secret is never used for invites.

Rotating the secret invalidates personal-link tokens and the email-hash dedupe and matching for outstanding invites.

If SMTP is not configured (or sending fails), the invite is removed (it does not count toward the daily cap) and the inviter sees: "We couldn't send the email. You can share your invite link instead." The personal link keeps working.

## Invite types and limits

- **Email invite**: single use, bound to the invited address, 14 days. A different verified address redeeming the token gets nothing and no error.
- **Personal link**: one active link per user, 25 uses, 14 days, one use per user. It can be regenerated (old one revoked) or revoked.
- At most **10 new email invites** per inviter per rolling 24 hours (revoked, expired and invites that reached an existing user count; failed sends do not).
- At most **5 link regenerations** per inviter per rolling 24 hours.
- Inviting yourself, an address already invited (pending), or someone who is already a friend or has a pending request creates nothing new.

## Where invites are redeemed

1. **Email and password sign-up**: the token's hash is saved on the user as `pendingInviteHash`; the request is created by `redeemInvitesOnConfirm` (`lib/account/confirmation.ts`) once the address is confirmed on `/verify-email`. The link works on any device.
2. **Google sign-in**: the login page stores the token in the `denotes_invite` cookie (httpOnly, SameSite=Lax, secure in production, 1 hour); `callbacks.signIn` redeems it. Failures never block sign-in.
3. **Existing users**: the "Send friend request" button on `/invite/[token]`, or after logging in from `/login?invite=<token>`. There is no side effect on GET.
4. **Fallback**: at confirmation and Google sign-in, pending email invites matching the verified address (by HMAC) are redeemed, up to 10.

## Collection and indexes

Collection `invites`. Indexes are created best-effort in code (`ensureInviteIndexes`); to create them manually:

```js
db.invites.createIndex({ tokenHash: 1 }, { unique: true });
db.invites.createIndex(
  { inviterId: 1, inviteeEmailHash: 1 },
  { unique: true, partialFilterExpression: { type: "email", status: "pending" } }
);
db.invites.createIndex({ inviterId: 1, createdAt: -1 });
db.invites.createIndex({ inviteeEmailHash: 1, status: 1 });
db.invites.createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 });
```

`purgeAt` is the expiry plus 30 days, so expired invites stay visible as "Expired" for a month.

## Privacy rules

- Email-invite tokens are 32 random bytes, stored only as a SHA-256 hash. Link tokens are derived from `HMAC(secret, inviterId:nonce)`; only the nonce and token hash are stored.
- The invited address is never stored in plaintext: only an HMAC (dedupe and matching) and the masked form (`maskEmail`) for the inviter's list.
- Tokens, invited addresses and hashes are never logged or returned, except the owner's own link URL.
- `/invite/[token]` shows only the inviter's display name (or masked name) and one identical generic message for every unusable token. It is `noindex` with `Referrer-Policy: no-referrer`.
- The invite email has no custom message; the inviter name and URL are HTML-escaped.

## Not covered by automated tests

The real OAuth round trip (that the cookie reaches `callbacks.signIn` in a deployed route handler), real SMTP delivery, and real MongoDB index and TTL behaviour. Verify manually after deploying.
