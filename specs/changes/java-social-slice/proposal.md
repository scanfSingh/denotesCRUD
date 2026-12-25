# Proposal: java-social-slice

## Problem Statement
Roadmap slice S2 (`specs/changes/java-common-flag/roadmap.md`, "Social and sharing") moves 19 server actions to the Java backend. That is too large for one reviewable change (S1 was 12), and it mixes two risk profiles: plain user and friend data, and token-signing invite code with a new secret. So S2 is split:

- **S2a (this change): profile and friends, 10 actions.** getUserProfile, updateUserProfile, searchUsers, getFriendsForSharing, sendFriendRequest, acceptFriendRequest, rejectFriendRequest, removeFriend, getFriends, getPendingFriendRequests.
- **S2b (later, not specified here): sharing and invites, 9 actions.** shareTopics, getSharedTopics, getSharedTopicsByMe, createEmailInvite, getMyInviteLink, regenerateInviteLink, listMyInvites, revokeInvite, redeemInviteAction.

The `specs/changes/java-social-slice` name covers S2a only; S2b gets its own `/feature`.

## Goals
- Serve the ten S2a actions from Java when their area is on, with identical user-visible behaviour, using the strangler pattern of the earlier slices.
- Two new areas (D14, one per action group): `profile` (`JAVA_API_PROFILE`) and `friends` (`JAVA_API_FRIENDS`).
- Keep email masking and public-user shaping identical, pinned by shared vectors.

## Non-Goals
- The nine S2b actions, `stashInviteForOAuth`, `lib/invites/*`, `lib/auth.ts`.
- Password change. It stays on the Next/Mongo path (bcrypt and credentials stay in Next, in line with D5).
- Fixing any quirk listed in Background; new indexes, migrations, UI changes, rate limits.
- Turning anything on in production. No env value is set or changed by this change.

## Acceptance Criteria
- [ ] 1. `JAVA_AREAS` has `profile: "JAVA_API_PROFILE"` and `friends: "JAVA_API_FRIENDS"` (eight areas), with the existing on/off/inherit rules and independent of each other.
- [ ] 2. With an area off or its shared config invalid, its actions behave exactly as today and no request is sent to Java.
- [ ] 3. With the area on, each action sends a request carrying a service token whose `sub` is the session user, and returns the same shape and values as the Mongo path (dates as `Date`).
- [ ] 4. Signed-out callers get today's results (`null`, `[]`, `{sent:[],received:[]}`, "Not authenticated"/"Unauthorized") with no request sent; every new Java route answers 401 without a valid token.
- [ ] 5. The profile page shows the same name, email, member date, provider and image; a missing name shows the email.
- [ ] 6. A name-only profile update stores the clamped name (100 units) and `updatedAt` on the caller's user document and nothing else. An empty submission still says "No changes provided".
- [ ] 7. Any submission with a new password uses the Next/Mongo path for the whole update (name included), with today's messages; no password is ever sent to Java.
- [ ] 8. User search needs 2+ trimmed characters, matches a name substring (never an "@"-shaped stored name) or an exact full email, case-insensitively, treats regex characters literally, excludes the caller, returns at most 10, and never returns an email address. The query travels in a request body, not a URL.
- [ ] 9. Friends list, sharing/assignment picker and pending requests show the same entries, masked names/emails and order as today.
- [ ] 10. Sending a request gives today's messages (self, user not found, already friends, already sent, already received), allows a new request after a rejection, and Next sends the same notification email only on success.
- [ ] 11. Only the recipient of a pending request can accept or reject it; otherwise "Friend request not found or already processed".
- [ ] 12. Removing a friend deletes the friendship and the shares in both directions; a non-friend gives "Friendship not found".
- [ ] 13. All four reads fall back to Mongo on any Java failure. Writes fall back only when nothing was sent (`JavaApiNotSent`); otherwise they show the generic "Failed to ..." message with no retry and no Mongo write.
- [ ] 14. `/profile` (profile update) and `/friends` (all four friend writes) are revalidated after success only.
- [ ] 15. TypeScript and Java agree on every shared vector (masking, public user shape, search escaping, friend-request decisions).
- [ ] 16. Java logs contain no names, emails, search text, tokens or notification data.
- [ ] 17. FEATURE_FLAGS.md, QUICK_START.md, `backend/README.md`, the denotes-project skill and the roadmap (S2 split, S2a actions marked done) are updated, including the merge-time step for the master switch.
- [ ] 18. `./gradlew test`, `npm test`, `npx tsc --noEmit` and `npm run build` pass.

## Background
All ten actions are in `app/actions.ts`. `getFriendsForSharing` only maps `getFriends`, so it needs no code change. `sendFriendRequest` uses `createPendingFriendRequest` (`lib/friends/requests.ts`), which invite code (`app/invite-actions.ts`, `lib/invites/redeem.ts`) also calls and which stays in TypeScript until S2b, so the rule exists in both languages for a while.

Quirks preserved and pinned:
1. The self-request check compares raw strings, so the caller's own id in different letter case passes it and creates a self-request.
2. Duplicate checking is read-then-insert (no unique index); concurrent sends can create two rows.
3. `removeFriend` deletes one friendship row; if duplicates exist the two stay friends.
4. Updating a name for a user id with no document reports success.
5. Friends and search results have no sort (database order).
6. An id that is not 24-hex produces the generic failure or "not found" text, depending on the input type, as the driver does today.
7. Names stored in existing `friendRequests` and `sharedTopics` rows are not rewritten after a rename.

One deliberate difference: accept/reject write with a filter of request id, recipient and `status:"pending"` (today the write filters by id only). It only matters for two simultaneous answers, where the second now gets "not found or already processed".

### Owner notes
- **Merge-time risk.** New areas inherit `JAVA_API_ENABLED=true`, and a merge to `main` starts the Java deploy (`.github/workflows/deploy-java-api.yml`) while Vercel deploys Next. If production has the master on (not verifiable from the repo), set `JAVA_API_PROFILE=false` and `JAVA_API_FRIENDS=false` on Vercel before merging, then remove them and redeploy once the Java deploy is healthy.
- **For S2b.** `lib/invites/token.ts` falls back to the auth secret when `INVITE_TOKEN_SECRET` is unset. D4 forbids giving Java the auth secret, so if production relies on that fallback, S2b needs a key transition or existing invite links stop working. Check this before specifying S2b. The roadmap also still says Render while the deploy target is AWS (`infra/`).
