# Design: linktopics-self-link-case

## Approach
In `linkTopics` and `unlinkTopics`, lowercase both ids after the session check and before anything else (`topicId = topicId.toLowerCase()`, same for `linkedTopicId`), inside the existing `try`. Then do one self check in `linkTopics`, above the Java/Mongo split, replacing the two copies. Lowercasing is used rather than `ObjectId.equals` because the guard runs before id validation and must not depend on parsing. A non-string argument now throws and returns the generic failure message.

In Java, `TopicLinkService.link` compares the parsed `ObjectId`s after parsing both and before the ownership lookups, and throws `ApiException(400, "A topic cannot be linked to itself")`. This is defence in depth: Next rejects first, so no new status mapping is needed in `lib/javaApi/topicLinksClient.ts` or `app/actions.ts`. The two deploys can happen in either order.

The report is a sibling script, so the orphan report's output and tests stay as they are.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `app/actions.ts` | modify | `linkTopics`, `unlinkTopics` only |
| `app/__tests__/topic-link-actions.java.test.ts` | modify | Replace the "quirk 16" test; add Mongo-path and case tests |
| `backend/src/main/java/com/denotes/api/topiclinks/TopicLinkService.java` | modify | Self check in `link` |
| `backend/src/main/java/com/denotes/api/topiclinks/TopicLinkRequest.java` | modify | Javadoc no longer says Java never compares the ids |
| `backend/src/test/java/com/denotes/api/topiclinks/TopicLinkControllerTest.java` | modify | Replace `uppercaseHexSelfLinkIsNotFixedInJava` |
| `backend/README.md` | modify | Topic-links POST row: add the 400 self-link message |
| `scripts/report-topic-self-links.js` | add | Read-only report |
| `scripts/report-orphan-topics.js` | modify | Also export `loadDotEnvLocal` for reuse |
| `scripts/__tests__/report-topic-self-links.test.ts` | add | |
| `package.json` | modify | Script `topics:self-links` |
| `QUICK_START.md` | modify | How to run the report |
| `.claude/skills/denotes-project/SKILL.md` | modify | List the new command |

## Data Model
No change. `topics.linkedTopics` remains an array of `ObjectId`.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `linkTopics` | yes (`getCurrentUserId`) | two topic ids, any case | unchanged shape; self-link message for any case variant |
| `unlinkTopics` | yes | two topic ids, any case | unchanged |
| `POST /api/v1/topic-links` | yes (service JWT) | `{topicId, linkedTopicId}` | 204; 400 `Invalid id`; **400 `A topic cannot be linked to itself`** (new); 404 `Topic not found` |
| `DELETE /api/v1/topic-links/{topicId}/{linkedTopicId}` | yes | two ids | unchanged |

Java check order: parse caller, parse both ids (400 `Invalid id`), self check, ownership (404). A self pair for a topic the caller does not own returns the self-link message on both sides and reveals nothing about the topic.

## Report script
`node scripts/report-topic-self-links.js [--user <userId>]`, using `MONGODB_URI`.
- Exports `findSelfLinks(topics)` and `formatReport(report)`; `main` runs only when executed directly.
- One `find` on `topics` (scoped by `userId` when `--user` is given), projection `userId` and `linkedTopics`.
- A topic is reported once when any entry satisfies `String(entry).toLowerCase() === String(topic._id).toLowerCase()`.
- Output is user ids, a count and topic ids. No titles or content.
- Same `--user` validation and error exit as `scripts/report-orphan-topics.js`.

## UI
None.

## Feature Flag / Env
None. `MONGODB_URI` already exists.
