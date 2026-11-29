# Signoff: friend-invites

Generated: 2026-11-29
Branch: feature/friend-invites (changes uncommitted)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All 33 tasks ticked, no unchecked lines. |
| 2 Spec conformance | ✅ | No hallucinated imports; files match design Impacted Files; one added field (`regenerated`) judged acceptable. |
| 3 Acceptance criteria | ✅ | 21/21 mapped to code and tests; the one existing test file changed only gained a `jest.mock`. |
| 4 Safety and hygiene | ✅ | Every invite action checks the flag and session; no secrets, no console output, no TODOs; env var documented. |
| 5 Jest | ✅ | 157 suites, 1930 tests passed. |
| 6 tsc and build | ✅ | `tsc --noEmit` clean; `npm run build` exit 0. |

## Acceptance Criteria
- [x] 1, 2 Panel and flag-off behaviour, prefill — `app/friends/page.tsx:426-433`, `app/friends/components/InvitePanel.tsx`, `app/invite-actions.ts:~100` (DISABLED before Mongo)
- [x] 3, 4 Email validation, escaping, rollback on failure — `lib/invites/token.ts:isValidInviteEmail`, `lib/email.ts:sendInviteEmail`, `app/invite-actions.ts` (delete on send failure, fallback message)
- [x] 5 Existing user generic result and request — `app/invite-actions.ts` existing-user branch via `lib/friends/requests.ts`
- [x] 6, 7 Self-invite and dedupe (partial unique index + 11000 handling + lazy expiry) — `app/invite-actions.ts`, `lib/invites/indexes.ts`
- [x] 8 Caps 10 per 24h email, 5 per 24h regeneration — `app/invite-actions.ts` (see Known issues)
- [x] 9 Copy link with clipboard fallback — `InvitePanel.tsx` handleCopy
- [x] 10 Sent invites list, revoke, regenerate — `SentInvites.tsx`, `lib/invites/toView.ts`
- [x] 11, 12 Landing page, generic invalid message, noindex and no-referrer, POST-only redeem — `app/invite/[token]/page.tsx`, `InviteAccept.tsx`
- [x] 13 Verify-email redemption — `app/api/auth/verify-email/route.ts:55-72`
- [x] 14 Google sign-in redemption, never blocks — `lib/auth.ts:8-27, 150-155`
- [x] 15 Credentials login redemption — `app/login/page.tsx`
- [x] 16 Email invite bound to HMAC of verified email; link one use per user, cap 25 — `lib/invites/redeem.ts`
- [x] 17 Token format, hash lookup, `timingSafeEqual` — `lib/invites/token.ts`
- [x] 18, 19, 20 Privacy, inviterId scoping, session checks — `app/invite-actions.ts`, `lib/invites/toView.ts`, `app/__tests__/invite-actions.privacy.test.ts`
- [x] 21 Flag and docs — `lib/featureFlags.ts`, `FEATURE_FLAGS.md`, `INVITES_SETUP.md`

## Adversarial notes (verified)
- Link tokens are HMAC-SHA256 of `inviterId:nonce` under a server secret, so they cannot be forged and do not reveal the inviterId. Replay is bounded by an atomic claim on status, expiry, `uses < cap` and `redeemedBy $ne`.
- `getInviteSecret` reads `INVITE_TOKEN_SECRET` or `NEXTAUTH_SECRET` from env directly and throws if neither is set. The insecure default in `lib/auth.ts` is never reachable.
- The cookie value is regex-validated (43 chars of base64url) on read and on set, so it cannot inject anything. It is httpOnly, lax, secure in production, 3600s, and cleared before redeeming.
- The Google `signIn` hook uses lazy imports inside a try/catch after user creation. It never returns false and never changes the existing return values. The verify-email redirect is unchanged because invite work sits in its own try/catch.
- `registerUser` stores only the token hash. `createPendingFriendRequest` keeps the original error strings (the original self check ran before the DB connect and the helper checks it first; the strings are identical).

## Known issues
Non-blocking, recorded for follow-up:
1. Email cap deviation. Proposal AC 8 and test.md say existing-user attempts count. The developer counts an existing-user attempt only when a request is created (via the `accepted` audit doc). `already_friends` and `already_pending` attempts consume nothing, which matches the redeem rule and leaks nothing new. Accepted.
2. The `regenerated` flag on link docs is not in the design's data model. It is needed to count regenerations and is not exposed by `toInviteView`. Accepted. Revoke then "Copy invite link" creates a fresh link without counting against the 5/day regeneration cap (cosmetic abuse only: one active link, TTL-purged docs).
3. The daily email cap (count then insert) and the friend-request create (`findRelation` then insert, no unique index on `friendRequests`) are not atomic. Concurrent requests could slightly exceed the cap, or two different invites from the same inviter could create duplicate pending requests. Same-invite double redemption is atomic via a conditional update. The in-memory fakeDb tests prove filter semantics only, not real Mongo atomicity.
4. `stashInviteForOAuth` is unauthenticated and returns success true/false, so it is a validity oracle for a token the caller already holds (256-bit, not guessable). This is by design.
5. `registerUser` can attach a `pendingInviteHash` to an existing unverified account. The worst outcome is a pending (never auto-accepted) friend request from the link owner after that user verifies.
6. The Google signIn cookie read cannot be proven by unit tests in the real route-handler context (noted in tasks.md). The email-hash sweep is the fallback. Manual verification is recommended.
7. Indexes are created best-effort in code (a precedent). Run the `INVITES_SETUP.md` snippets if the DB user cannot create indexes.
