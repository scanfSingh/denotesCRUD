# Proposal: linktopics-self-link-case

## Problem Statement
A topic can be linked to itself by passing its own id in a different letter case. `linkTopics` in `app/actions.ts` compares the two ids as raw strings, while `ObjectId` parsing is case-insensitive, so `linkTopics(id, id.toUpperCase())` passes the guard and adds the topic to its own `linkedTopics`. The Java backend (`backend/src/main/java/com/denotes/api/topiclinks/TopicLinkService.java`) has no self check at all and relies on the Next.js guard.

## Goals
- Reject a self-link whatever the letter case of the ids, on the Next/Mongo path and in the Java topic-links API.
- Keep TypeScript and Java behaviour and messages in step.
- Give the owner a read-only list of self-links already stored.

## Non-Goals
- Cleaning up existing data (no write script, no automatic cleanup).
- New env vars or feature flags, or any other change to `JAVA_API_TOPIC_LINKS` behaviour.
- Fixing the same raw-string pattern outside topic links (listed under Follow-ups).
- Editing the historical `specs/changes/java-core-data-slice/` files.

## Acceptance Criteria
- [ ] AC1: With Java off, linking a topic to its own id in any letter case (lower/upper, upper/lower, mixed) returns `{ success: false, error: "A topic cannot be linked to itself" }` and writes nothing.
- [ ] AC2: With `JAVA_API_TOPIC_LINKS` on, the same inputs return the same result and send no request to Java.
- [ ] AC3: `POST /api/v1/topic-links` with the same id twice, in any letter case, returns 400 `{"error":"A topic cannot be linked to itself"}` and writes nothing.
- [ ] AC4: `linkTopics` and `unlinkTopics` lowercase both ids before using them, on both paths. Linking or unlinking two different topics with uppercase ids still succeeds.
- [ ] AC5: Linking an already linked pair again, with ids in a different letter case, does not add a second entry (`$addToSet` of the same `ObjectId`).
- [ ] AC6: `unlinkTopics(X, X)` still succeeds on both paths, so a stored self-link can be removed.
- [ ] AC7: `npm run topics:self-links` lists, per user and by id only, every topic whose `linkedTopics` contains its own id (stored as `ObjectId` or string, any case), and prints "No self-links found." otherwise. `--user <userId>` limits it to one user. The script performs no writes.
- [ ] AC8: No Jest or JUnit test still asserts that a case-variant self-link succeeds.
- [ ] AC9: No new env var or flag is introduced.

## Background
- **Self check**: it appears twice in `linkTopics`, once in the Java branch and once in the Mongo branch, both as `topicId === linkedTopicId`.
- **Duplicate check**: there is no separate string comparison for duplicate links. Both sides use `$addToSet` with a parsed `ObjectId` (`app/actions.ts`, `MongoTopicLinkRepository.addLink`), which is already case-insensitive. AC5 pins this. The only writer of non-empty `linkedTopics` is `linkTopics` / `TopicLinkService.link`.
- **Unlink**: has no self check, and must not gain one. `unlinkTopics(X, X)` pulls a self-link.
- **Existing self-links**: `LinkedChips` (`app/topics/components/LinkedChips.tsx`) resolves `linkedTopics` against all topics, so a self-link should show as a chip with the topic's own title and an Unlink button.
- **Pinned quirk**: quirk 16 in `specs/changes/java-core-data-slice/proposal.md` is pinned by `app/__tests__/topic-link-actions.java.test.ts` and `backend/src/test/java/com/denotes/api/topiclinks/TopicLinkControllerTest.java`. This change supersedes it.

## Follow-ups (same pattern, not fixed here)
Found by reading code; none was run.

| Where | Effect of a different-case id |
| ----- | ----------------------------- |
| `lib/friends/requests.ts` (`createPendingFriendRequest`, `fromId === toId`) and `app/actions.ts` (`sendFriendRequest`, `userId === toUserId`) | Both self checks pass and a friend request to oneself is inserted |
| `app/actions.ts` (`setUserAdmin`, `callerId === targetUserId`) | An admin can get past "You can't remove your own admin access". The last-admin guard still applies |
| `app/actions.ts` (`updateTopic`, `topicFormInput`) and `backend/src/main/java/com/denotes/api/topics/TopicService.java` (`!parent.equals(id)`) | A topic can be made its own parent. Effect on the topic tree not traced |
| `app/actions.ts` (`shareTopics`, merge of existing and new `topicIds` through a string `Set`) | Duplicate detection misses, so the same topic id can be stored twice in a share |
| `app/actions.ts` (`updateTask`, `assignedToId !== previousAssignee`) and `backend/src/main/java/com/denotes/api/tasks/TaskService.java` | The unchanged assignee gets the assignment email again |

Suggested order: friend request and admin self checks first (guard bypasses), then topic parent, then the rest.
