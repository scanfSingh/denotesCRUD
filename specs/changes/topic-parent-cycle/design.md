# Design: topic-parent-cycle

## Approach
Before writing a non-empty parent on update: normalise it, reject it if it is the topic's own id, then walk the topic's subtree (the walk delete already uses) and reject it if it is in there. The walk goes down from the edited topic, is scoped by userId, and runs before any write.

The self check lives in Next ahead of both branches, so no request is sent. The descendant check on the Java path is Java's; Next only maps the two 400 messages back. Java repeats the self check for direct API callers.

The check applies to every submitted non-empty parent, including one equal to the stored value. The editor always sends the current parent, so editing the title of a topic that is already in a loop is rejected until its parent is changed to "No Parent". This keeps one rule and needs no extra read of the stored parent.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/topics/parent.ts | add | Messages, `normalizeParentId`, `isSelfParent`, `isInSubtree` |
| lib/topics/__tests__/parent.test.ts | add | Includes TS/Java message parity |
| lib/topics/cascade.ts | unchanged | `collectSubtree`, `idForms` reused |
| app/actions.ts | modify | `topicFormInput`, `createTopic`, `updateTopic` |
| app/__tests__/topic-actions.parent.test.ts | add | Mongo and Java paths |
| app/__tests__/topic-actions.java.test.ts | modify | Replace the self-parent assertion |
| backend/src/main/java/com/denotes/api/topics/TopicService.java | modify | Checks, normalisation; reuse `subtree` |
| backend/src/test/java/com/denotes/api/topics/TopicControllerTest.java | modify | Replace `updateAbsentAndSelfParentLeftUntouched`; add cases |
| backend/README.md | modify | New 400s on `PUT /api/v1/topics/{id}` |
| scripts/report-topic-parent-cycles.js | add | Read-only report |
| scripts/__tests__/report-topic-parent-cycles.test.ts | add | |
| package.json | modify | Script `topics:parent-cycles` |
| .claude/skills/denotes-project/SKILL.md | modify | List the script under Commands |

## Rules (same on both sides)
`parent` is the submitted value, `id` the edited topic.

| `parent` | Create | Update |
| -------- | ------ | ------ |
| absent | no parent | unchanged |
| `""` | no parent | clear (`null`) |
| whitespace only | no parent | unchanged |
| equals `id` (trimmed, case-insensitive) | n/a | 400, self message |
| 24-hex, in the subtree of `id` | n/a | 400, subtree message |
| 24-hex, otherwise | store lowercase | store lowercase |
| not 24-hex | store trimmed (unchanged) | store trimmed (unchanged) |

A non-hex value can never name a topic, so it needs no walk.

Order on update: auth, title (and in Java, description and id parsing), self check, subtree walk, write. No ownership lookup is added; a miss still gives "Topic not found" from the write.

Messages (exact):
- `A topic cannot be its own parent`
- `A topic cannot be moved under one of its subtopics`

## TypeScript
`lib/topics/parent.ts` (not in the `"use server"` file, which can only export async functions):
- `SELF_PARENT_ERROR`, `SUBTREE_PARENT_ERROR`.
- `normalizeParentId(raw)`: trimmed; lowercased when 24-hex.
- `isSelfParent(topicId, parent)`: normalised parent is non-empty and equals `topicId.toLowerCase()`.
- `isInSubtree(findChildren, topicId, parent)`: `collectSubtree(findChildren, topicId.toLowerCase()).ids.includes(normalizeParentId(parent))`. The root id must be lowercased, because the walk compares strings.

`updateTopic`:
- Move the title check above the Java branch (one copy), followed by `isSelfParent`.
- Java branch: return the message when a `JavaApiHttpError` with status 400 carries either constant.
- Mongo branch: when the normalised parent is non-empty and 24-hex, call `isInSubtree` with `find({ userId: new ObjectId(userId), parentTopicId: { $in: idForms(parentIds) } }, { projection: { _id: 1 } })`.
- Replace `parentTopicId !== topicId` with the normalised value.

`topicFormInput`: drop the `selfId` parameter and its silent omission. Normalise a non-blank parent; pass `""` and whitespace through unchanged. `createTopic` stores `normalizeParentId`.

The walk's `topic subtree too large` error is left to the existing catch ("Failed to update topic").

## Java (`TopicService`)
- Constants with the same two messages; throw `ApiException(400, ...)`.
- Trim the parent with `JsWhitespace.trim` (`common/JsWhitespace.java`) so it matches JS `trim()`; lowercase via `new ObjectId(p).toHexString()` when `ObjectId.isValid(p)`.
- Self check with `equalsIgnoreCase`.
- Descendant check: `subtree(uid, tid, new Document()).containsKey(new ObjectId(parent))`. The root document is only used by delete, so a placeholder is enough. `MAX_SUBTREE` still throws and yields 500, which Next shows as the generic error.
- `create` uses the same normalisation.
- No `TopicRepository` change: `findChildren` is already scoped by userId.

## Report script
`node scripts/report-topic-parent-cycles.js [--user <userId>]`, following `scripts/report-topic-self-links.js` (reuse `loadDotEnvLocal`, `MONGODB_URI`, projection `{ userId: 1, parentTopicId: 1 }`, `find` only). Export pure `findParentCycles(topics)` and `formatReport(report)`.

- Compare ids as lowercase strings (string or ObjectId form), within one user.
- Report `selfParentTopics` and `parentCycles` (length 2 or more), each loop once, starting at its smallest id and following parent links.
- Walk iteratively with a visited set; no recursion.
- Subtopics hanging below a loop are not listed.
- Repair: open `/topics?topicId=<id>` as that user, choose "No Parent", save.

## Data Model
No schema change. New writes of `parentTopicId` are lowercase when 24-hex.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `updateTopic` | session | topicId, FormData | adds the two errors |
| `createTopic` | session | FormData | unchanged |
| `PUT /api/v1/topics/{id}` | service token | TopicRequest | adds two 400s |
| `POST /api/v1/topics` | service token | TopicRequest | unchanged |

## UI
None. The picker already filters self and descendants, and `TopicsEditView` already shows `result.error`.

## Deploy Order
With `JAVA_API_TOPICS` on, ship the Java build too. Until then, an old Java build still accepts a descendant parent (self-parent is already stopped by Next).

## Feature Flag / Env
None. This is a bug fix, so no new flag despite the usual per-feature convention.
