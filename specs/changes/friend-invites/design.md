# Design: friend-invites

## Approach
A new `invites` collection holds two kinds of invite. **Email invites** carry a random 32-byte token that exists only in the emailed URL (Mongo stores its SHA-256 hash and an HMAC of the invited address). **Personal links** carry a token derived server-side as `HMAC(secret, inviterId + ":" + nonce)` where `nonce` is a stored 16-byte random value; Mongo stores the token's hash and the nonce, so the owner can always re-copy the same URL without the raw token being stored. Regenerate rotates the nonce.

Redemption is one shared function, `redeemInvite` (`lib/invites/redeem.ts`), that can run with no session (it takes the user id and verified email as arguments). It is called from four places: (1) `app/api/auth/verify-email/route.ts` after the email is verified, (2) `lib/auth.ts` `callbacks.signIn` for Google, (3) the `redeemInviteAction` server action (signed-in landing button and post-credentials-login), and (4) the email-match sweep `redeemEmailInvitesForUser` used by (1) and (2). Friend requests are created by a new shared helper `createPendingFriendRequest` (`lib/friends/requests.ts`), extracted from `sendFriendRequest` so both paths follow identical rules (self, accepted or pending in either direction).

### Decisions (kept from the outline, or changed with the reason)
| Topic | Decision |
| ----- | -------- |
| Storage | New `invites` collection, every user-facing query scoped by `inviterId`. Kept. |
| Token | 32 bytes, base64url (43 chars), 14-day expiry, hash-only at rest. Kept. Link tokens are HMAC-derived (see above) **so the owner can re-copy the link**; a pure random token stored only as a hash could never be shown again. |
| Redeem point (email/password) | **verify-email route.** The token is validated at `registerUser` time and only its hash is saved on the user doc as `pendingInviteHash`; the route redeems it after setting `emailVerified`, then `$unset`s it. This survives the verification round trip in any browser and needs no cookie. The invite is never redeemed before the email is verified. |
| Redeem point (Google) | **`callbacks.signIn`** (not `events`: events run after the callback and cannot see the user id we resolve there). Token comes from a cookie `denotes_invite`: `httpOnly`, `sameSite: "lax"` (Strict would not be sent on the cross-site OAuth return), `secure` in production, `path: "/"`, `maxAge: 3600`. It is set by the `stashInviteForOAuth` server action called just before `signIn("google")`. The sign-in callback reads it with `await cookies()` from `next/headers`, redeems, deletes it, and never lets a failure return `false`. |
| Redeem point (already a user) | `redeemInviteAction` server action: after credentials login on `/login?invite=`, and from the landing page button for signed-in users. |
| Email match without token | Kept: at verify and at Google sign-in, pending email invites whose `inviteeEmailHash` equals the HMAC of the now-verified address are redeemed (max 10 per sweep). Only verified addresses qualify. |
| Landing | **Changed:** `/invite/[token]` renders the card (needs the inviter name) instead of redirecting. Signed-out: links to `/login?invite=<token>&mode=signup` and `/login?invite=<token>`. Signed-in: a "Send friend request" button, **not** an automatic GET side effect, because a cross-site link would otherwise let anyone force a visitor to send requests to them. One click, no leakage. |
| Email-bound token redeemed by a different email | **Rejected.** The redeemer's verified-email HMAC must equal the invite's. Silent no-op for mismatches (indistinguishable from "nothing to redeem"). A forwarded email gives the forwardee nothing; they can use the inviter's personal link. |
| Shareable link | Multi-use, cap 25, 14 days, one active per inviter, regenerate (revokes old, new nonce) and revoke. Each user can consume it once (`redeemedBy` set). Already-friends or pending relations do not consume a use. |
| Existing user | Looked up server-side (case-insensitive exact email, same as `searchUsers`). Request sent via the shared helper; generic outcome codes; counted toward the cap by writing an `accepted` audit invite doc. The existence signal equals what exact-email search already gives, and the cap bounds enumeration. |
| Stored invitee address | **Changed:** the plaintext address is not stored (outline stored `inviteeEmailLower`). Stored: `inviteeEmailHash` (HMAC-SHA256, keyed by the invite secret) for dedupe and matching, and `inviteeEmailMasked` (`maskEmail`) for the inviter's list. The plaintext lives only in memory while the email is sent. Masked by default, as decided. |
| Email helper name | `sendInviteEmail` (as requested; outline said `sendFriendInviteEmail`). No custom message. |
| Indexes | **Created in code, best-effort and idempotent** by `ensureInviteIndexes()` (memoised per process, failures logged, never thrown), and documented in `INVITES_SETUP.md` for manual creation. No prior change creates indexes (none exist in the repo), so this sets the precedent, and a unique partial index closes the dedupe race. Correctness does not depend on them except that a duplicate-key error is handled as "already invited". |
| Flag | `social.invites`, `NEXT_PUBLIC_FF_INVITES !== "false"`. |

### Token and secret handling (`lib/invites/token.ts`)
- `INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/`; anything else is rejected before hashing.
- `hashToken(token)` = hex SHA-256. `lookup` is `findOne({ tokenHash })`; after the fetch, `safeEqualHex(doc.tokenHash, hash)` (`timingSafeEqual` on equal-length buffers) is asserted as a defence-in-depth check.
- `getInviteSecret()` = `process.env.INVITE_TOKEN_SECRET || process.env.NEXTAUTH_SECRET`; throws if neither is set (so the insecure development default in `lib/auth.ts` is never used for invites). Actions catch this and return a generic error.
- `hmacEmail(email)` normalises (trim, lowercase) then HMAC-SHA256 hex. `generateLinkToken(inviterId, nonce)` is HMAC-SHA256 base64url (32 bytes = 43 chars).
- `generateEmailToken()` = `crypto.randomBytes(32).toString("base64url")`.

### Redeem algorithm (`redeemInvite({ tokenHash, userId, userEmail })`)
1. Find by `tokenHash`; none, or `status` not `pending`/`active`, or `expiresAt <= now` returns `{ outcome: "invalid" }` (one outcome for all failure kinds; internally logged by id only as `invalid`, with no reason detail).
2. Email type: `safeEqualHex(inviteeEmailHash, hmacEmail(userEmail))` else `invalid`.
3. `inviterId === userId` returns `self`.
4. Relationship check via the shared helper's `findRelation` (accepted or pending in either direction) returns `already_friends` or `already_pending`; no use consumed. An email invite is still marked accepted in that case so it stops being pending.
5. Claim atomically. Email: `updateOne({ _id, status: "pending", expiresAt: { $gt: now } }, { $set: { status: "accepted", acceptedBy, acceptedAt } })`. Link: `updateOne({ _id, status: "active", expiresAt: { $gt: now }, uses: { $lt: cap }, redeemedBy: { $ne: userId } }, { $inc: { uses: 1 }, $addToSet: { redeemedBy: userId } })`. `matchedCount 0` returns `invalid` (or `already_redeemed` when `redeemedBy` already contains the user, so double redemption is idempotent).
6. `createPendingFriendRequest(inviterId, userId)`; on thrown error, best-effort undo of the claim (email: back to pending; link: `$inc -1`, `$pull`) and log by ids only.
7. Result: `sent | already_friends | already_pending | self | already_redeemed | invalid`.

`redeemEmailInvitesForUser({ userId, email })` finds pending, unexpired invites with the email's HMAC (limit 10) and calls steps 3-7 for each. Inviter-agnostic by design: keyed by verified-email HMAC.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/featureFlags.ts` | modify | Add `social.invites`. |
| `FEATURE_FLAGS.md` | modify | Document `NEXT_PUBLIC_FF_INVITES` in "Social Features". |
| `INVITES_SETUP.md` | add | Env var, indexes, limits, cookie, privacy rules, SMTP behaviour. |
| `SECURITY_NOTES.md`, `EMAIL_SETUP.md` | modify | One short pointer each (invite email escaping; missing SMTP fallback). |
| `lib/invites/types.ts` | add | `InviteDoc`, `InviteView`, `InviteStatus`, outcome unions, constants (TTL 14 d, cap 10 per 24 h, link regenerations 5 per 24 h, link use cap 25). |
| `lib/invites/token.ts` | add | Token, hash, HMAC, validation, `normalizeEmail`, `isValidInviteEmail`. |
| `lib/invites/indexes.ts` | add | `ensureInviteIndexes(db)`. |
| `lib/invites/redeem.ts` | add | `redeemInvite`, `redeemEmailInvitesForUser`, `redeemPendingInviteHash`. |
| `lib/invites/cookie.ts` | add | `INVITE_COOKIE`, `inviteCookieOptions()`, `readInviteCookie()`, `clearInviteCookie()`. |
| `lib/invites/toView.ts` | add | Whitelist mapper from `InviteDoc` to `InviteView` (no hashes, no ObjectIds). |
| `lib/friends/requests.ts` | add | `findRelation`, `createPendingFriendRequest` extracted from `sendFriendRequest`. |
| `app/actions.ts` | modify | `sendFriendRequest` delegates to the helper (identical error strings); `registerUser` accepts `invite` form field and stores `pendingInviteHash` (new and re-verification paths). |
| `lib/email.ts` | modify | Add `isEmailConfigured()` and `sendInviteEmail(toEmail, inviterName, inviteUrl)`. |
| `app/invite-actions.ts` | add | `"use server"`; exports only async functions (see Server Actions). |
| `app/invite/[token]/page.tsx` | add | Server component landing page + `generateMetadata`. |
| `app/invite/[token]/InviteAccept.tsx` | add | Small client component: "Send friend request" button with live region. |
| `app/friends/components/InvitePanel.tsx` | add | Client: email form, copy link, live region. |
| `app/friends/components/SentInvites.tsx` | add | Client: list, revoke, regenerate. |
| `app/friends/page.tsx` | modify | Render `InvitePanel` in the empty-result block when the flag is on; `SentInvites` in the Requests tab. |
| `app/login/page.tsx` | modify | Read `invite` and `mode`; pass invite to `registerUser`; call `stashInviteForOAuth` before Google sign-in; call `redeemInviteAction` after credentials login; generic "You've been invited" banner. |
| `app/api/auth/verify-email/route.ts` | modify | After verification, redeem `pendingInviteHash` and email-match invites in try/catch; redirect unchanged. |
| `lib/auth.ts` | modify | In the Google branch of `signIn`, redeem the cookie token and email-match invites (try/catch, never `return false`). |

## Data Model
Collection `invites` (all ids ObjectId in Mongo, strings in client payloads):
```ts
type InviteDoc = {
  _id: ObjectId;
  inviterId: ObjectId;
  type: "email" | "link";
  tokenHash: string;               // SHA-256 hex of the raw token
  status: "pending" | "accepted" | "revoked" | "expired" | "active";
  // "pending" (email, awaiting), "active" (link), "accepted" (email used, or existing-user audit),
  // "revoked", "expired" (set lazily on re-invite/regenerate; reads also derive it from expiresAt)
  createdAt: Date;
  expiresAt: Date;                 // createdAt + 14 days
  purgeAt: Date;                   // expiresAt + 30 days, TTL index target
  // email only
  inviteeEmailHash?: string;       // HMAC-SHA256(normalised email)
  inviteeEmailMasked?: string;     // maskEmail(email)
  acceptedBy?: ObjectId; acceptedAt?: Date;
  // link only
  linkNonce?: string;              // 16 random bytes hex, rotated on regenerate
  uses?: number; cap?: number;     // cap = 25
  redeemedBy?: ObjectId[];         // <= cap entries
};
```
`users` gains an optional `pendingInviteHash: string` (a token hash, unset on verify). Nothing else changes.

Indexes (`ensureInviteIndexes`, also in `INVITES_SETUP.md`):
- `{ tokenHash: 1 }` unique.
- `{ inviterId: 1, inviteeEmailHash: 1 }` unique, `partialFilterExpression: { type: "email", status: "pending" }` (atomic dedupe).
- `{ inviterId: 1, createdAt: -1 }` (rate limit, listing).
- `{ inviteeEmailHash: 1, status: 1 }` (verify and Google email-match sweep).
- `{ purgeAt: 1 }` with `expireAfterSeconds: 0` (TTL; expired docs stay visible as "Expired" for 30 days).

Rate limit queries count `invites` where `inviterId = me`, `type: "email"`, `createdAt >= now - 24h` (all statuses). Failed-send rollback deletes the doc so it does not count.

## Server Actions / API
All in `app/invite-actions.ts` unless noted; each first checks the flag (`featureFlags.social.invites`), then `getCurrentUserId()` (from `app/actions.ts`, which uses `lib/auth.ts`), and calls `revalidatePath("/friends")` only (a constant path, never containing invite data) after mutations.

| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `createEmailInvite(email)` | yes | raw address string | `{ success: true, status: "sent" }` or `{ success: true, status: "already_on_denotes_request_sent" \| "already_friends" \| "already_pending" }` or `{ success: false, error }` with `error` one of: Unauthorized, Invites are disabled, "Enter a valid email address", "That's your own email address.", "You've already invited this address.", "You've reached today's invite limit. Try again tomorrow.", "We couldn't send the email. You can share your invite link instead.", "Something went wrong". Never echoes the address. |
| `getMyInviteLink()` | yes | none | `{ success: true, url, expiresAt, uses, cap }` (creates the link if none active). Only action that returns a raw token (inside `url`, to its owner). |
| `regenerateInviteLink()` | yes | none | same as above for the new link; old link revoked; limited to 5 per rolling 24 h. |
| `listMyInvites()` | yes | none | `InviteView[]` (`_id`, `type`, `status` with derived "expired", `maskedEmail`, `createdAt`, `expiresAt`, `uses`, `cap`), newest first, max 50, scoped by `inviterId`. |
| `revokeInvite(inviteId)` | yes | invite id string | `{ success }` or `{ success: false, error: "Invite not found" }`; query `{ _id, inviterId: me, status: { $in: ["pending", "active"] } }`. Idempotent. |
| `redeemInviteAction(token)` | yes | token string | `{ success: true, outcome: "sent" \| "already_friends" \| "already_pending" \| "self" \| "already_redeemed" }` or `{ success: false, error: "This invite link isn't valid anymore" }`. |
| `stashInviteForOAuth(token)` | no | token string | `{ success: boolean }`; sets the cookie only if the token is well-formed and resolves to a usable invite; response is identical-shaped for invalid (success false) and sets nothing. Rate: relies on token entropy; no oracle beyond what the token holder already knows. |
| `getInviteLanding(token)` (in `lib/invites/landing.ts`, called by the page) | no | token | `{ valid: true, inviterName }` or `{ valid: false }`; name via `publicDisplayName`. Not a server action. |
| `GET /api/auth/verify-email` | no | `token` (existing) | unchanged redirects; additionally redeems invites silently. |
| `lib/auth.ts` `callbacks.signIn` | n/a | n/a | unchanged return values; additionally redeems invites silently. |

Logging: `logError(scope, error, { userId })` and `logger.info(scope, msg, { inviteId, outcome })` only. Never pass emails, tokens, hashes, or `error` objects that embed them (SMTP errors are logged through the existing `sendEmail` path, which logs provider and operation only).

## UI
- `app/friends/page.tsx` stays a client component. In the empty-result block (`!searching && query.length >= 2 && results.length === 0`), when `featureFlags.social.invites`, render `<InvitePanel initialEmail={looksLikeEmail(query) ? query.trim() : ""} />` below the existing message.
- `InvitePanel` (client): heading "Invite them to denotes"; `<label htmlFor>` + `<input type="email" autoComplete="off">`; `<button type="submit">Send email invite</button>` (disabled while pending); `<button type="button">Copy invite link</button>`; a `role="status" aria-live="polite"` region for confirmations and a `role="alert"` for errors. On clipboard failure it reveals a `readOnly` input (labelled "Your invite link") that is focused and selected, with a hint to copy manually. The typed address is not kept in state after success and is never logged.
- `SentInvites` (client): list in the Requests tab, `<ul>` with each row showing a type label, `MaskedEmail` for email invites, a status badge (text, not color alone), expiry date, uses for links, and `<button>Revoke</button>`; for the active link also `<button>Regenerate</button>`. Live-region message on each action. Hidden when the flag is off or the list is empty.
- `/invite/[token]` (server component, `dynamic = "force-dynamic"`): reads the session via `auth()`. `generateMetadata` returns `robots: { index: false, follow: false }` and `other: { referrer: "no-referrer" }`. Card text for valid: "<name> invited you to denotes". Invalid: "This invite link isn't valid anymore" with a "Go to sign in" link. The page never renders the token back and never includes an email. `InviteAccept` is the only client piece.
- `/login`: read `invite` (validated against `INVITE_TOKEN_RE` client-side before use) and `mode=signup` (preselect sign-up). Generic banner "You've been invited to denotes. Sign up or log in to connect." shown when `invite` is present and the flag is on. The token is never written to localStorage or logged by `console`.

## Feature Flag / Env
- Flag: `social.invites` in `lib/featureFlags.ts`, `process.env.NEXT_PUBLIC_FF_INVITES !== "false"` (default on). Gates the Friends UI, every invite action (checked server-side), the landing route (renders the generic invalid message when off), and the invite hooks in register, verify-email and Google sign-in. Documented in `FEATURE_FLAGS.md`.
- Env: `INVITE_TOKEN_SECRET` (optional; falls back to `NEXTAUTH_SECRET`; invites are unavailable if neither is set). Existing: `NEXTAUTH_URL` (base for invite URLs), `EMAIL_FROM`, `EMAIL_PASSWORD` or `EMAIL_APP_PASSWORD` (missing means email invites report the fallback message; the personal link still works). Documented in `INVITES_SETUP.md`. Rotating the secret invalidates link tokens and email-hash dedupe/matching for outstanding invites (documented).

## Security and privacy notes
- Forced-action risk avoided: no state change on GET.
- Enumeration: bounded by the 10 per 24 h cap; outcome equals exact-email search.
- Token in URL: `no-referrer`, `noindex`; hosting access logs may contain it; email tokens are single-use and expire in 14 days.
- Cookie holds the raw token for at most one hour, httpOnly, deleted on redeem.
- Masking: `inviteeEmailMasked` and `publicDisplayName` are the only identity strings that leave the server.
- Missed-by-design: an invitee who verifies in a browser, never signs in with Google and used a different email than invited and has no token gets no request. Documented, not a bug.
