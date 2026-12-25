# Design: java-social-slice

## Approach
Same strangler pattern as `specs/changes/java-core-data-slice`. Each action keeps its signature and Mongo code. When its area is on and the shared Java config is valid, it calls a typed wrapper (`lib/javaApi/profileClient.ts`, `friendsClient.ts`) through `javaFetch`, then does the side effects Next owns (`revalidatePath`, friend-request email). Java adds a `profile` package and extends `friends`, using raw `Document` access, repository interfaces whose methods take the caller id, and the existing security, error handling, `common.JsWhitespace` and `privacy` ports.

### Decisions
- **Routing.** `getUserProfile`, `updateUserProfile` use `profile`; `searchUsers`, `getFriends`, `getPendingFriendRequests` and the four friend writes use `friends`. `getFriendsForSharing` inherits via `getFriends`.
- **Password.** `updateUserProfile` calls Java only when `newPassword` is empty and `name.trim()` is non-empty, sending `{name: clampName(name)}`. Every other case runs the existing code (including "No changes provided", which sends nothing). This keeps the single-write atomicity and keeps bcrypt out of Java.
- **Ids.** For send/accept/reject/remove, an argument that is not a string matching `/^[0-9a-fA-F]{24}$/` takes the Mongo path (nothing sent), reproducing quirk 6 exactly. The raw `userId === toUserId` check stays first. Java's self check also compares the raw strings, not ObjectIds (quirk 1).
- **Cross-user reads.** Search, recipient lookup and friend/sharer names necessarily read other users. They are restricted to what the caller may see: search excludes `sub` and returns only `{_id, name, maskedEmail}`; friend lookups start from `friendRequests` filtered by `sub`; `users` is read with a `name`/`email` projection. All writes are filtered by `sub`. No Java response reads `password` or verification fields.
- **Search.** Next trims (JS `trim`) and short-circuits under 2 characters. Java escapes the same character set as the TypeScript (moved to `escapeRegex` in `lib/friends/search.ts`) and passes the pattern to MongoDB as `$regex` with `$options:"i"`; it never uses `Pattern.quote` or matches in Java. Filter: `_id $ne sub`, `$or[ $and[name regex, name $not /@/], email ^escaped$ ]`, limit 10, no sort. POST, so an email typed into search is not in any URL or access log.
- **Public shape.** `privacy.PublicNames` gains `toPublicUser` (`publicDisplayName` + `MaskEmail.maskEmail`).
- **Stored names.** Pending requests return `fromName`/`toName` raw; Next applies `sanitizeStoredName`, as today. New request rows store `publicDisplayName` of both users, computed in Java.
- **Lone surrogates.** `clampName` can cut a surrogate pair. The Node driver stores U+FFFD; Java must replace unpaired surrogates with U+FFFD before writing the name.
- **Errors.** Java error strings are codes Next maps to today's messages, matched on status and string so that an old Java build's 404 `Not found` is never shown as "User not found". Unmatched errors are rethrown into the action's outer catch (generic message).
- **Read fallback.** Catch every error, log unless `JavaApiNotSent`, continue to Mongo. `getUserProfile` returns `null` without fallback only for 404 `User not found`.
- **Notify.** `POST /requests` returns `notify: {to, toName, fromName}` when the recipient has a non-empty email; Next calls `sendFriendRequestEmail` fire-and-forget with the existing `.catch(logError)`. The address is server to server only and never logged.
- **Order of operations.** Send: both user lookups, then the relation query (`$or` both directions, status `pending`/`accepted`), then insert. Remove: find one accepted row either direction, delete it (filtered by `_id` and `sub`), then `deleteMany` on `sharedTopics` both directions. No transactions, as today.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/javaApi/config.ts` | modify | two registry entries, `isJavaProfileEnabled`, `isJavaFriendsEnabled` |
| `lib/javaApi/profileClient.ts` | add | `javaGetProfile`, `javaUpdateProfileName` |
| `lib/javaApi/friendsClient.ts` | add | search, list, pending, send, accept, reject, remove |
| `lib/friends/search.ts` | add | `escapeRegex`, moved from `searchUsers` |
| `app/actions.ts` | modify | Java branches in nine actions |
| `lib/javaApi/__tests__/{config,profileClient,friendsClient}.test.ts` | modify/add | |
| `app/__tests__/{profile,friend}-actions.java.test.ts` | add | |
| `lib/friends/__tests__/socialVectors.test.ts` | add | TypeScript side of the vectors |
| `app/__tests__/{java-server-only,java-backend-docs,java-roadmap}.test.ts` | modify | add `app/friends`, `app/profile`; new env names; S2a rows |
| `backend/src/test/resources/vectors/social.json` | add | `escapeRegex`, `toPublicUser`, friend-request cases |
| `backend/src/main/java/com/denotes/api/profile/{ProfileController,ProfileService,ProfileRepository,MongoProfileRepository}.java` | add | plus small request/response records |
| `backend/src/main/java/com/denotes/api/friends/{FriendController,FriendService,FriendRepository,MongoFriendRepository}.java` | add | plus records; `FriendshipLookup` unchanged |
| `backend/src/main/java/com/denotes/api/privacy/PublicNames.java` | modify | `toPublicUser` |
| `backend/src/test/java/com/denotes/api/{profile,friends}/*Test.java` | add | MockMvc (`ApiTestBase`, `TestTokens`), Mockito |
| `backend/src/test/java/com/denotes/api/security/JwtSecurityTest.java`, `backend/src/test/java/com/denotes/api/logging/LogRedactionTest.java` | modify | new routes; redaction |
| `FEATURE_FLAGS.md`, `QUICK_START.md`, `backend/README.md`, `.claude/skills/denotes-project/SKILL.md`, `specs/changes/java-common-flag/roadmap.md` | modify | |

No change to `infra/`, `app/friends`, `app/profile`, `app/invite-actions.ts`, `lib/invites/`.

## Data Model
None. `users` (read; write `name`, `updatedAt` only), `friendRequests` `{from, to: ObjectId, fromName, toName, status, createdAt, updatedAt}`, `sharedTopics` (delete only). Both runtimes use them concurrently.

## Server Actions / API
`sub` is the caller. Server action signatures and return shapes are unchanged.

| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `GET /api/v1/profile` | Yes | none | 200 `{_id, email?, name, createdAt?, provider?, image?}` (`name` else email); 404 `User not found` |
| `PUT /api/v1/profile` | Yes | `{name}` (non-blank, at most 100 units) | 204, also when no document matched; 400 `Invalid request body` |
| `POST /api/v1/friends/search` | Yes | `{query}` | 200 `[{_id, name, maskedEmail}]`; empty under 2 characters |
| `GET /api/v1/friends` | Yes | none | 200 `[{_id, name, maskedEmail, friendshipId}]` |
| `DELETE /api/v1/friends/{friendId}` | Yes | id | 204; 404 `Friendship not found`; 400 `Invalid id` |
| `GET /api/v1/friends/requests` | Yes | none | 200 `{sent, received}` of `{_id, from, fromName?, to, toName?, status, createdAt?, updatedAt?}`, each `createdAt` desc |
| `POST /api/v1/friends/requests` | Yes | `{toUserId}` | 201 `{notify?}`; 409 `self`, `already_friends`, `pending_sent`, `pending_received`; 404 `user_not_found`; 400 `Invalid id` |
| `POST /api/v1/friends/requests/{id}/accept` | Yes | id | 204; 404 `Friend request not found or already processed`; 400 `Invalid id` |
| `POST /api/v1/friends/requests/{id}/reject` | Yes | id | same as accept |

## UI
None.

## Feature Flag / Env
- New Next server-only variables: `JAVA_API_PROFILE`, `JAVA_API_FRIENDS`. Infrastructure switches in the `JAVA_AREAS` registry, not in `lib/featureFlags.ts`.
- Java: no new variables.
- Rollout: Java first, Next second; see the merge-time step in the proposal. Rollback: set the area to `false` and redeploy Next.
