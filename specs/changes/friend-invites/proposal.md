# Proposal: friend-invites

Branch: `feature/friend-invites` (from `main`, after `friends-email-masking` merged).

## Problem Statement
On the Friends screen, when a search finds no matching user, the searcher is stuck. They should be able to invite that person by email, or share a personal invite link. When the invitee joins (or, if already a user, is reached) the two are connected through a normal pending friend request. Invites must not become an abuse channel (spam, enumeration of addresses, forced friending) and must never expose any other user's email, consistent with `friends-email-masking`.

## Goals
- Zero search results on the Friends screen show an "Invite them" panel with (a) an invite-by-email form (pre-filled when the search text is an email) and (b) a "Copy invite link" button.
- Two clearly distinct invite types:
  - **Email invite**: single-use, bound to the invited email address, expires in 14 days.
  - **Personal invite link**: one active link per user, multi-use (capped at 25 redemptions), expires in 14 days, can be regenerated (rotated) and revoked.
- An invitee who signs up through an invite (email/password with verification, or Google), or who signs in as an already-existing user, receives a **pending** friend request from the inviter. Nothing is auto-accepted.
- `/invite/[token]` shows "<inviter display name> invited you to denotes" using the sanitised display name only, and works for signed-in users.
- Abuse limits: 10 new email invites per inviter per rolling 24 hours, dedupe of pending invites to the same address, revoke.
- Behind the `social.invites` flag (`NEXT_PUBLIC_FF_INVITES`, default on).

## Non-Goals
- Email masking itself (done in `friends-email-masking`; reused here).
- Bulk or contacts-import invites, referral rewards, invite analytics, phone or SMS invites.
- Custom invite messages (no free text from the inviter reaches the email; removes an injection surface).
- Per-IP rate limiting and CAPTCHA.
- Resending an email invite (the inviter revokes and re-invites; the revoked one still counts toward the cap).
- Emailing the inviter when an invite is accepted (they see "accepted" in the list).
- Changing the verification email template or the 24-hour verification expiry.

## Acceptance Criteria
- [ ] 1. With `social.invites` on, a Friends search of at least 2 characters returning zero users shows an "Invite them" panel containing a labelled email input, a "Send email invite" button and a "Copy invite link" button. With the flag off, the existing "No users found" text shows and nothing else, and every invite server action returns `{ success: false, error: "Invites are disabled" }` without touching Mongo.
- [ ] 2. When the search text is an email address the invite input is pre-filled with it; otherwise it is empty. The panel never appears while results exist or while searching.
- [ ] 3. Sending an email invite validates the address (single address, max 254 chars, no whitespace or control characters), sends an email through `sendInviteEmail` in `lib/email.ts`, and shows a confirmation in a polite live region. All user-supplied text in the email (inviter display name) is HTML-escaped; the invite URL is attribute-escaped; the invited address never appears in the body or subject.
- [ ] 4. If email delivery is not configured (no SMTP password env) or sending fails, no invite remains pending (the document is removed, it does not count toward the cap and does not block a retry), and the inviter sees "We couldn't send the email. You can share your invite link instead." No stack trace or config detail is shown.
- [ ] 5. If the address belongs to an existing user, no invite email is sent. A pending friend request is created through the same rules as `sendFriendRequest` (including its notification email to that user), and the inviter sees only "They're already on Denotes. We sent them a friend request." (or "You're already friends." / "A friend request is already pending."). The response contains no email, masked email, user id or name.
- [ ] 6. Inviting your own address returns "That's your own email address." and creates nothing.
- [ ] 7. Repeating an invite to the same address while one is pending returns "You've already invited this address." and sends no second email (also when the address differs only by case or surrounding whitespace). Once the earlier invite is expired, revoked or accepted a new one may be sent.
- [ ] 8. An inviter can create at most 10 new email invites in any rolling 24 hours (revoked, expired and existing-user attempts count). The 11th returns "You've reached today's invite limit. Try again tomorrow." and sends nothing. Link regenerations are capped separately at 5 per rolling 24 hours.
- [ ] 9. "Copy invite link" returns the inviter's active personal link (creating one if none exists), copies it with `navigator.clipboard.writeText`, and falls back to a focused read-only text field the user can copy manually when the Clipboard API is unavailable or rejects. A live-region message confirms either outcome. Repeated clicks return the same URL (no rotation).
- [ ] 10. A "Sent invites" list (Requests tab, only when the flag is on and the user has invites) shows each invite's type (email or link), the **masked** invited address for email invites, status (Pending, Accepted, Expired, Revoked) and, for links, uses and cap. Pending email invites and the active link have a real "Revoke" button; the link also has "Regenerate". Revoked, expired and used tokens are rejected at redeem time.
- [ ] 11. `/invite/[token]` for a valid token renders "<inviter display name> invited you to denotes" (display name sanitised via `publicDisplayName`, never an email) with "Create account" and "Sign in" links to `/login?invite=<token>`. For any unusable token (malformed, unknown, expired, revoked, used, link at cap) it renders one identical generic message ("This invite link isn't valid anymore") with a link to `/login`, with the same status and no distinguishing content. The page sets `noindex` and `Referrer-Policy: no-referrer` metadata.
- [ ] 12. For a signed-in visitor, `/invite/[token]` shows the same card with a "Send friend request" button (no GET side effect). Pressing it redeems the invite and confirms; redeeming your own invite, or when already friends or pending, returns a calm message and creates nothing.
- [ ] 13. Credentials sign-up with a valid token (or with the invited email, no token) creates the pending request from the inviter to the new user only when their email is verified (in the verify-email route), exactly once, even if the verification link is opened in a different browser or twice.
- [ ] 14. Google sign-in with an invite cookie (or whose verified address matches a pending email invite) creates the pending request on that sign-in, whether the Google user is new or already existed. Failure to redeem never blocks sign-in.
- [ ] 15. A user who logs in with email/password from `/login?invite=<token>` has the invite redeemed after login, exactly once.
- [ ] 16. An email invite redeems only for the invited address: a different verified address with the same token gets no request and no error distinguishing the case. A link invite may be redeemed by many different users, up to the cap, but the same user cannot consume it twice. An inviter redeeming their own invite does nothing.
- [ ] 17. Tampered, truncated, wrong-alphabet, overlong or unknown tokens are rejected without a database error. Tokens are looked up by SHA-256 hash and compared with `crypto.timingSafeEqual`; raw tokens are never stored in Mongo (the link token is derived server-side from a stored random nonce and an HMAC secret).
- [ ] 18. No log line, error message, `revalidatePath` argument or serialised server-action response contains an invitee email, a raw token or a token or email hash. Invite list responses expose only `_id`, `type`, `status`, `maskedEmail`, `createdAt`, `expiresAt`, `uses`, `cap`.
- [ ] 19. Every invite query made on behalf of the current user is scoped by `inviterId = current user id`; revoking another user's invite returns "Invite not found" and changes nothing. The only inviter-agnostic queries are the redeem paths keyed by an unguessable token hash or by the verified-email HMAC.
- [ ] 20. All invite actions require a session; unauthenticated callers get `{ success: false, error: "Unauthorized" }`.
- [ ] 21. `social.invites` is defined in `lib/featureFlags.ts` (`NEXT_PUBLIC_FF_INVITES !== "false"`) and documented in `FEATURE_FLAGS.md`; `INVITES_SETUP.md` documents the new env var, indexes and limits.

## Background
- `lib/auth.ts` (next-auth v5 beta, JWT sessions, Credentials + Google; no Mongo adapter in practice, users are written directly). `callbacks.signIn` creates or updates the Google user and returns `false` on error. There are no `events` configured.
- Registration: `registerUser` in `app/actions.ts` inserts the user with a hex `verificationToken` (24 h) and calls `sendVerificationEmail`; `app/api/auth/verify-email/route.ts` finds the user by that token, sets `emailVerified`, and redirects to `/login?verified=true`. The verification link contains only the verification token, so an invite cannot ride in it without changing that contract.
- `app/login/page.tsx` is a client component using `useSearchParams` (`verified`, `error`), `signIn("google", { callbackUrl: "/" })`, `signIn("credentials")` and `registerUser(formData)`.
- Friends: `sendFriendRequest` in `app/actions.ts` creates `friendRequests` docs (`from`/`to` ObjectIds, `status` pending/accepted/rejected), refuses self, existing pending or accepted in either direction, then emails the recipient. `searchUsers` matches name substring or exact email and returns `toPublicUser` (masked) results. The Friends page is a client component; the empty-result block is in `app/friends/page.tsx` ("No users found matching ...").
- `lib/privacy/publicUser.ts` and `lib/privacy/maskEmail.ts` provide `publicDisplayName`, `clampName`, `looksLikeEmail`, `toPublicUser`, `maskEmail`.
- `lib/email.ts` has `sendEmail` (returns `false` and logs when SMTP is missing or fails) and escapes user text with `escapeHtml` / `escapeAttrUrl`. Base URL is `process.env.NEXTAUTH_URL || "http://localhost:3000"`.
- `lib/logger.ts` scrubs email-shaped strings and sensitive keys, but callers must still not pass emails or tokens.
- No code or doc in the repo creates Mongo indexes today.
