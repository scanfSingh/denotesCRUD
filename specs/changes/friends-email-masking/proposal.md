# Proposal: friends-email-masking

## Problem Statement
The Friends screen shows other users' full email addresses (friend list and user search), so a user can see email ids they should not. The leak is also server-side: `searchUsers`, `getFriends`, `getFriendsForSharing`, `getAllUsers` and `getFamilies` return the full `email` to the client. Several actions also use `user.name || user.email` as the display-name fallback. They store or return that value in `fromName`/`toName` (friend requests), `assignedToName`/`createdByName` (tasks), `sharedByName`/`sharedWithNames` (sharing) and `Family.members[].name`. A full email therefore reaches the client, and is persisted in Mongo, even where no `email` field exists. At registration `name` defaults to the raw email (`app/actions.ts`, register action), so many users have an email as their stored name.

This is a privacy fix: other users' emails must be masked, enforced in the server action layer. Hiding them in the UI alone is not enough.

## Goals
- A single pure helper masks emails (readable, not reversible) and is the only way another user's email is serialised.
- No action result or API response contains another user's full email. Admin-gated admin actions are the documented exception.
- The UI still identifies people by name, initials and masked email, and uses user ids (never email) for keys and identity.
- Friend search keeps working by name, and by an exact full email. Partial email matches no longer return results, so the search cannot be used to enumerate addresses.
- Legacy stored data where `name` equals an email, and persisted `*Name` fields that hold an email, are sanitised at read time. New writes never persist a raw email as a display name.
- The user's own email stays visible to them (Profile, Navigation).

## Non-Goals
- Invite flow (email invite and invite link when a search finds nobody). It is a new feature with its own flag, data model and sign-up hooks, so it is split into the follow-up change `friend-invites` (outline in `specs/changes/friend-invites/`). This change only leaves the empty search state ready for it. The "No users found" message stays as is, and the invite UI is added by `friend-invites`. Order: this change ships first.
- Rate limiting or abuse protection for `searchUsers` (noted as a follow-up).
- Changing registration so that `name` no longer defaults to the email. Read-time sanitising covers it. A data migration to rewrite stored names is also out of scope.
- Hiding emails from admins. See the Background decision.
- Masking the recipient's own address in notification emails, which are sent to that user's own address.
- Feature flag. This is a privacy fix and ships always-on. No flag is added to `lib/featureFlags.ts`.
- Removing the Families feature (disabled by default via `NEXT_PUBLIC_FF_FAMILIES`). Its action output is still masked because the route stays reachable.

## Acceptance Criteria
- [ ] `maskEmail("john.doe@gmail.com")` returns `j***@gmail.com`. Domains on a public-provider allowlist (gmail.com, outlook.com, yahoo.com, etc.) are shown in full, and any other domain has its first label masked, e.g. `maskEmail("jane@acme-corp.co.uk")` returns `j***@a***.co.uk`.
- [ ] The first character is shown only when the FULL local part (plus-tag included) has 3 or more characters. `a@gmail.com` and `ab@gmail.com` give `***@gmail.com`, and a bare `+tag@gmail.com` gives `***@gmail.com`. The tag is never shown (`jo+news@gmail.com` gives `j***@gmail.com`). Input is lowercased and trimmed, and Unicode local parts are masked by code point without breaking surrogate pairs.
- [ ] `maskEmail` never throws and never returns the input. `null`, `undefined`, `""` and invalid input (no `@`, empty local or domain) return `""` or `***` as specified in design.md.
- [ ] The Friends tab shows each friend's name and masked email. The full email appears nowhere in the DOM.
- [ ] Search results show name and masked email. The full email appears nowhere in the DOM.
- [ ] The Requests tab shows the sender or recipient name. For users whose name is an email, it shows the masked email, never the raw one.
- [ ] `getFriends`, `getFriendsForSharing`, `searchUsers`, `getPendingFriendRequests`, `getFamilies`, `getTasks`, `getSharedTopics` and `getSharedTopicsByMe` return results whose `JSON.stringify` does not contain a sentinel other-user email, even when the stored `name` fields equal that email.
- [ ] The result types expose `maskedEmail` and have no `email` field for other users (`User`, `Friend`, `Family.members[]`). Any remaining raw-email consumer fails `tsc`.
- [ ] `searchUsers` matches by case-insensitive name substring (regex-escaped), and by exact case-insensitive full email. A partial-email query such as `jo@gm` or `gmail` returns no user matched only by email. A query containing regex metacharacters does not throw or match everything.
- [ ] `searchUsers` excludes the current user and never returns a user whose only match is a partial match on a stored name containing `@`. Any stored name containing `@` is excluded from name matching.
- [ ] `getAllUsers` (unused, returns every user) is removed from `app/actions.ts`.
- [ ] `sendFriendRequest`, `createTask`, `updateTask` and `shareTopics` persist `fromName`/`toName`/`assignedToName`/`createdByName`/`sharedByName`/`sharedWithNames` as `name` or the masked email, never the raw email.
- [ ] Notification emails (friend request, task assigned, topic shared) are still sent to the recipient's real address. The sender and assignee names in subject and body are never a raw email.
- [ ] The Assign To dropdown on `/crud` and the Share modal friend picker show name plus masked email. Both use the user id as key and value.
- [ ] The Families page member and search rows show masked emails.
- [ ] The Profile page, Navigation and LogoutButton still show the signed-in user's own full email.
- [ ] `getAllUsersForAdmin` and `getAdminStats` still return full emails for admins and an empty result for non-admins, and the admin page is unchanged.
- [ ] No `logError` or `logger` call in changed code includes an email address.

## Background
Exploration findings (all paths verified):
- `app/friends/page.tsx` is a client component. It renders `friend.email` (line ~251) and `user.email` in search results (~390), and the placeholder says "Search by email or name". Request rows use `request.fromName` / `request.toName`.
- `app/actions.ts`:
  - `getFriends`, `getFriendsForSharing` and `searchUsers` return `email`, with `name: friend.name || friend.email`.
  - `searchUsers` builds `new RegExp(query.trim(), "i")` from raw user input (regex injection) and matches `email` by partial substring, so any user can enumerate addresses. It also returns friends and pending users, and computes `friendIds` and `pendingIds` without using them.
  - `sendFriendRequest` persists `fromName`/`toName` as `name || email`. `getPendingFriendRequests` returns them verbatim.
  - `createTask` and `updateTask` persist `assignedToName` and `createdByName` as `name || email`. `getTasks` back-fills missing names the same way.
  - `shareTopics` persists `sharedByName` and `sharedWithNames` as `name || email`. `getSharedTopics` and `getSharedTopicsByMe` return them (the latter computes `recipientName` as `name || email`).
  - `getFamilies` returns `members[].email`.
  - `getAllUsers` returns every user's email and has no UI consumer.
  - `getUserProfile` returns the caller's own email, which is correct.
  - `getAllUsersForAdmin` and `getAdminStats` return emails and are gated by `isCurrentUserAdmin()`.
- Consumers: `app/components/ShareTopicsModal.tsx` (~146 shows `user.email`), `app/crud/page.tsx` (~611 renders `{user.name} ({user.email})`; initials and avatar colour come from `*Name`), `app/families/page.tsx` (~262, ~297), `app/components/home/SharedWithYou.tsx` (initials from `sharerName`), and the Topics shared source (`app/topics/components/SharedTopicList.tsx`, `SharedTopicReader.tsx`, `app/topics/useSharedTopics.ts`), which show `sharedByName`. All of these are fixed by sanitising names in the server mappers.
- `lib/email.ts` templates take `senderName` / `assignerName` / `sharerName` and render only names, so they are safe once the callers pass sanitised names. The subject line uses the raw name, so the same sanitising covers it.
- `lib/rag/*` and `lib/home/*` contain no email handling. `app/components/Navigation.tsx`, `LogoutButton.tsx` and `app/profile/page.tsx` show the session user's own email, which is allowed.
- No existing test asserts on other users' email text, so no current selector breaks. Selectors that change are listed in test.md.

Decisions recorded:
1. Masking format: `first-char + ***` `@` domain. Public providers keep the domain, because it reveals nothing identifying. Custom or corporate domains have the first label masked, because the domain can identify a person's employer. A fixed `***` length avoids leaking local-part length. The first character is shown only when the full local part, tag included, has 3 or more characters, and the plus-tag is never shown. ASCII `*` is used rather than a bullet so it copies safely and is read predictably by screen readers.
2. Scope: all other users are masked, including accepted friends, since the request says users should not see email ids. Admins keep full emails: `getAllUsersForAdmin` and `getAdminStats` are already server-gated by `isCurrentUserAdmin()` and moderation needs the real address. The caller's own email is unchanged.
3. Display fallback: `name` if set and not email-shaped, else the masked email, else "Unnamed user".
4. Search: name substring plus exact full email. Exact-email lookup is an acceptable oracle because the searcher must already know the address, and the result is masked. Rate limiting is out of scope (follow-up).
5. Server enforcement: a `toPublicUser` mapper plus `publicDisplayName` and `sanitizeStoredName` helpers are the only path from a user document to a client payload. Types drop the `email` field, so the compiler flags raw-email use.
6. No feature flag.
