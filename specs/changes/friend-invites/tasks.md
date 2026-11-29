# Tasks: friend-invites

## Implementation Checklist

### Types and flag
- [x] 1. Add `social.invites` (`NEXT_PUBLIC_FF_INVITES !== "false"`) to `lib/featureFlags.ts`.
- [x] 2. Create `lib/invites/types.ts` with `InviteDoc`, `InviteView`, status and outcome unions, and constants (`INVITE_TTL_DAYS=14`, `EMAIL_INVITE_DAILY_CAP=10`, `LINK_REGEN_DAILY_CAP=5`, `LINK_USE_CAP=25`, `PURGE_AFTER_DAYS=30`).

### Lib / data layer
- [x] 3. Create `lib/invites/token.ts`: `INVITE_TOKEN_RE`, `isValidTokenFormat`, `generateEmailToken`, `generateLinkToken(inviterId, nonce)`, `hashToken`, `safeEqualHex`, `getInviteSecret` (throws when unset), `hmacEmail`, `normalizeEmail`, `isValidInviteEmail`, `expiryFrom(now)`.
- [x] 4. Create `lib/invites/toView.ts`: whitelist mapper to `InviteView` with derived `expired` status and `maskedEmail`.
- [x] 5. Create `lib/invites/indexes.ts`: `ensureInviteIndexes(db)` (unique `tokenHash`; partial-unique `{inviterId, inviteeEmailHash}`; `{inviterId, createdAt}`; `{inviteeEmailHash, status}`; TTL on `purgeAt`), memoised per process, failure logged by scope only and swallowed.
- [x] 6. Create `lib/friends/requests.ts` with `findRelation` and `createPendingFriendRequest(db, fromId, toId)` returning a result code (`created`, `already_friends`, `pending_sent`, `pending_received`, `self`, `user_not_found`), extracted from `sendFriendRequest` without behaviour change.
- [x] 7. Update `sendFriendRequest` in `app/actions.ts` to delegate to the helper, mapping codes to the existing error strings and keeping the background notification email and `revalidatePath`.
- [x] 8. Create `lib/invites/redeem.ts`: `redeemInvite`, `redeemEmailInvitesForUser`, `redeemPendingInviteHash` per the design's algorithm (atomic claims, rollback on request failure, ids-only logging).
- [x] 9. Create `lib/invites/cookie.ts`: `INVITE_COOKIE`, `inviteCookieOptions()` (httpOnly, lax, secure in production, path `/`, maxAge 3600), `readInviteCookie()`, `clearInviteCookie()` using `cookies()` from `next/headers`.
- [x] 10. Create `lib/invites/landing.ts`: `getInviteLanding(token)` returning `{ valid, inviterName }` using `publicDisplayName`.
- [x] 11. Add `isEmailConfigured()` and `sendInviteEmail(toEmail, inviterName, inviteUrl)` to `lib/email.ts` (escape name with `escapeHtml`, URL with `escapeAttrUrl`/`escapeHtml`, strip control characters from the subject, never include the invitee address in body or subject).

### Server actions / API
- [x] 12. Create `app/invite-actions.ts` (`"use server"`, async exports only): `createEmailInvite` (flag, auth, validate, self check, cap, existing-user path, dedupe, insert, send, rollback on failure).
- [x] 13. In `app/invite-actions.ts` add `getMyInviteLink` and `regenerateInviteLink` (nonce derivation, one active link, regen cap, URL from `NEXTAUTH_URL`).
- [x] 14. In `app/invite-actions.ts` add `listMyInvites` and `revokeInvite` (scoped by `inviterId`, whitelist mapper).
- [x] 15. In `app/invite-actions.ts` add `redeemInviteAction` and `stashInviteForOAuth`.
- [x] 16. Update `registerUser` in `app/actions.ts`: read optional `invite` field; when the flag is on and the token resolves to a usable invite, `$set` `pendingInviteHash` on the new user and on the existing-unverified user path; no change to responses.
- [x] 17. Update `app/api/auth/verify-email/route.ts`: after marking verified, `redeemPendingInviteHash` then `redeemEmailInvitesForUser` inside a try/catch that cannot alter the redirect; `$unset` `pendingInviteHash`.
- [x] 18. Update `lib/auth.ts` Google `signIn`: after the user id is resolved, read and clear the cookie, redeem it, then `redeemEmailInvitesForUser`; wrap in its own try/catch so sign-in never fails because of invites; skip when the flag is off.

### Components and pages
- [x] 19. Create `app/friends/components/InvitePanel.tsx` (labelled email input, submit button, copy-link button with clipboard fallback field, live and alert regions).
- [x] 20. Create `app/friends/components/SentInvites.tsx` (list with status text, masked email via `MaskedEmail`, Revoke and Regenerate buttons, live region).
- [x] 21. Update `app/friends/page.tsx`: render `InvitePanel` in the empty-result block with `initialEmail`, and `SentInvites` in the Requests tab, both behind `featureFlags.social.invites`.
- [x] 22. Create `app/invite/[token]/InviteAccept.tsx` (client button calling `redeemInviteAction`, live region).
- [x] 23. Create `app/invite/[token]/page.tsx` (force-dynamic, `generateMetadata` with noindex and no-referrer, valid card, signed-in variant, single generic invalid message).
- [x] 24. Update `app/login/page.tsx`: `invite` and `mode=signup` params, banner, pass `invite` to `registerUser`, `stashInviteForOAuth` before Google `signIn`, `redeemInviteAction` after credentials login.

### Docs
- [x] 25. Document `NEXT_PUBLIC_FF_INVITES` in `FEATURE_FLAGS.md`.
- [x] 26. Create `INVITES_SETUP.md` (env var, indexes with `createIndex` snippets, limits, cookie, privacy rules, missing-SMTP behaviour, secret rotation effect); add pointers in `SECURITY_NOTES.md` and `EMAIL_SETUP.md`.

### Tests (write alongside each task; files listed in test.md)
- [x] 27. `lib/invites/__tests__/token.test.ts`, `toView.test.ts`, `indexes.test.ts`, `cookie.test.ts`, `docs.test.ts`.
- [x] 28. `lib/friends/__tests__/requests.test.ts` and extend the existing friend-request tests to prove `sendFriendRequest` behaviour is unchanged.
- [x] 29. `lib/invites/__tests__/redeem.test.ts`.
- [x] 30. `lib/__tests__/email.invite.test.ts`.
- [x] 31. `app/__tests__/invite-actions.test.ts` and `invite-actions.privacy.test.ts`.
- [x] 32. `app/__tests__/actions.register-invite.test.ts`, `app/api/auth/verify-email/__tests__/route.invite.test.ts`, `lib/__tests__/auth.invite.test.ts`.
- [x] 33. `app/invite/__tests__/page.test.tsx`, `app/friends/__tests__/page.invite.test.tsx`, `app/login/__tests__/page.invite.test.tsx`, `lib/__tests__/featureFlags.invites.test.ts`.

## Notes
- Order matters: 1-11 (no UI or route depends on anything later), then 12-18, then 19-24, then docs. Task 7 must keep the existing `sendFriendRequest` tests green before building on the helper.
- A `"use server"` file may export only async functions, so constants and types live in `lib/invites/`.
- `createEmailInvite` order is fixed: flag, auth, validate, self, cap, existing-user, dedupe, insert, send. Existing-user attempts write an `accepted` audit doc so they count toward the cap.
- `callbacks.signIn` reading `cookies()` could not be proven by unit tests (the real route-handler context); the email-hash sweep is the fallback so Google sign-in still connects an emailed invitee if the cookie is unreadable. Verify manually.
- Never pass the invited address, a token, or a hash to `logger`/`logError`, `revalidatePath`, or a thrown `Error` message.
- Do not add anything to the `noRawHtmlSinks` allowlist; no raw HTML sinks are needed.
- Keep the rest of the existing `__tests__` suites passing (`npm test`), `npx tsc --noEmit`, `npm run build`.
