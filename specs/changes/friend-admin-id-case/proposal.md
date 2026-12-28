# Proposal: friend-admin-id-case

## Problem Statement
Two guards compare user ids as raw strings, while `ObjectId` parsing is case-insensitive. Passing your own id in a different letter case gets past them:

1. **Friend requests.** `sendFriendRequest` (`app/actions.ts`) and `createPendingFriendRequest` (`lib/friends/requests.ts`) both compare `from === to`. A request to yourself is inserted and a notification email is sent to you.
2. **Admin access.** `setUserAdmin` (`app/actions.ts`) compares `callerId === targetUserId`, so an admin can remove their own admin access. The last-admin guard still applies.

These are follow-ups 1 and 2 in `specs/changes/linktopics-self-link-case/proposal.md`.

## Goals
- Refuse a self friend request and self admin removal whatever the letter case of the id.
- Refuse to accept an already stored self request, so it cannot become a self friendship.
- Give the owner a read-only list of self friend requests and self friendships already stored.

## Non-Goals
- Cleaning up stored data (no write script, no automatic cleanup).
- New env vars or feature flags.
- Any UI change. `removeBlockedReason` (`app/admin/components/UserDetailsPanel.tsx`) compares two database-sourced ids and needs no change.
- A self check in reject or remove: they must keep working so stored self rows can be cleared.
- Follow-ups 3 to 5 of the previous change (topic parent, `shareTopics` merge, task assignee email).
- Any Java change, and any edit to the `feature/java-social-slice` branch.

## Acceptance Criteria
- [ ] AC1: `sendFriendRequest` with the caller's own id in any letter case returns `{ success: false, error: "You cannot send a friend request to yourself" }`, inserts nothing, sends no email and revalidates nothing.
- [ ] AC2: `createPendingFriendRequest` returns `{ code: "self" }` without touching the database when the two ids differ only in letter case, in either argument.
- [ ] AC3: A friend request between two different users still works with an uppercase id, and an existing request in the same direction is still reported as `pending_sent` (not `pending_received`).
- [ ] AC4: `setUserAdmin(ownIdInAnyCase, false)` returns "You can't remove your own admin access. Ask another admin." and writes nothing.
- [ ] AC5: Removing another admin, or granting admin, with an uppercase id still succeeds. The env-admin and last-admin refusals are unchanged.
- [ ] AC6: A stored self friendship can still be removed with `removeFriend`, and a stored pending self request can still be rejected.
- [ ] AC7: `npm run friends:self` lists, per user and by id only, every `friendRequests` document whose `from` and `to` are the same user (stored as `ObjectId` or string, any case), grouped by status, and prints "No self friend requests or self friendships found." otherwise. `--user <userId>` limits it to one user. The script performs no writes.
- [ ] AC8: No test asserts that a case-variant self request or self admin removal succeeds.
- [ ] AC9: No new env var or flag is introduced.
- [ ] AC10: `acceptFriendRequest` on a pending request whose sender is the caller (same user by case-insensitive or `ObjectId` comparison) returns `{ success: false, error: "You cannot accept a friend request from yourself" }`, leaves the row `pending` and revalidates nothing. Accepting another user's request is unchanged.

## Background

### Audit of the friend flows
Found by reading code; nothing was run.

| Flow | Id handling | Verdict |
| ---- | ----------- | ------- |
| Send (`sendFriendRequest`, `createPendingFriendRequest`) | Raw string self check | **Bypass. Fixed here** |
| Accept (`acceptFriendRequest`) | Query by `ObjectId` request id, recipient and `status: "pending"` | No string comparison, but it accepts a stored self request and creates a self friendship. **Refused here** (owner decision) |
| Reject (`rejectFriendRequest`) | Same query shape as accept | No issue |
| Cancel | No cancel action exists; the Sent Requests list in `app/friends/page.tsx` has no button | Nothing to fix |
| Remove (`removeFriend`) | `ObjectId` filters only | No issue. Must keep accepting your own id so self friendships can be removed |
| Invites (`app/invite-actions.ts`, `lib/invites/redeem.ts`) | Self checks use email, or two ids from the session and database | Not client-controlled. Also covered by the helper fix |
| `shareTopics` recipient check | `includes(userId)` is raw, but the later friend check also compares raw strings, so a case variant is refused | No bypass; unchanged |

Stored self rows are visible to their owner: a self friendship appears in the friends list with Remove, and a pending self request appears under received requests with Reject (`getFriends`, `getPendingFriendRequests` query by the caller's `ObjectId` in either direction).

### Java
- On `main`, `backend/src/main/java/com/denotes/api/friends/` holds only the read-only `FriendshipLookup.areAcceptedFriends`, which takes parsed `ObjectId`s. It creates nothing and needs no change. There is no admin API in Java.
- **`feature/java-social-slice` (spec only, unmerged, read at commit 5b2a013) needs the same fix before it is implemented.** It deliberately preserves this quirk: quirk 1 in its `proposal.md`, the "Ids" decision in `design.md` ("Java's self check also compares the raw strings, not ObjectIds"), and row 10 of `test.md` ("case-variant self id creates the row"). Those should instead compare case-insensitively in TypeScript above the Java/Mongo split and compare parsed `ObjectId`s in Java, and the shared `social.json` friend-request vectors should expect `self`. That branch is not edited here.

## Decisions
- The owner decided that `acceptFriendRequest` refuses a stored self request. Reject and Remove stay unchanged.
