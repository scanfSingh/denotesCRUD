# Design: topic-parent-cycle

## Approach
On update with a non-blank parent, read the topic (scoped by userId) and compare the normalised submitted parent with the normalised stored one. If they are equal, the parent is not changing: leave the field out of the write and run no checks. If they differ, reject the topic's own id, then walk the topic's subtree (the walk delete already uses) and reject a parent found in there. All of this happens before any write.

Both checks live with the code that owns the stored data: Next for the Mongo path, Java for the Java path. With Java on, Next does not know the stored parent, so it sends the parent through and only maps the two 400 messages back.

A topic already in a loop keeps saving as long as its parent is not changed; `npm run topics:parent-cycles` lists such topics. An unchanged parent is not rewritten in canonical form, because lowercasing a legacy uppercase id would turn a dangling link into a real one without any check.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/topics/parent.ts | add | Messages, `normalizeParentId`, `isSameParent`, `isSelfParent`, `isInSubtree` |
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
| equals the stored parent (both normalised) | n/a | unchanged, no checks |
| differs from stored, equals `id` (case-insensitive) | n/a | 400, self message |
| differs from stored, 24-hex, in the subtree of `id` | n/a | 400, subtree message |
| differs from stored, 24-hex, otherwise | store lowercase | store lowercase |
| differs from stored, not 24-hex | store trimmed (unchanged) | store trimmed (unchanged) |

A non-hex value can never name a topic, so it needs no walk.

Rows apply top to bottom. On create there is no stored parent, so any non-blank value is normalised and stored.

Order on update: auth, title (and in Java, description and id parsing), then for a non-blank parent: read the topic (miss gives "Topic not found"), unchanged test, self check, subtree walk; then write. An absent, `""` or blank parent needs no read.

Messages (exact):
- `A topic cannot be its own parent`
- `A topic cannot be moved under one of its subtopics`

## TypeScript
`lib/topics/parent.ts` (not in the `"use server"` file, which can only export async functions):
- `SELF_PARENT_ERROR`, `SUBTREE_PARENT_ERROR`.
- `normalizeParentId(raw)`: trimmed; lowercased when 24-hex.
- `isSameParent(submitted, stored)`: `normalizeParentId(submitted) === normalizeParentId(String(stored ?? ""))`. `stored` may be a string, an `ObjectId` or absent.
- `isSelfParent(topicId, parent)`: normalised parent is non-empty and equals `topicId.toLowerCase()`.
- `isInSubtree(findChildren, topicId, parent)`: `collectSubtree(findChildren, topicId.toLowerCase()).ids.includes(normalizeParentId(parent))`. The root id must be lowercased, because the walk compares strings.

`updateTopic`:
- Java branch: no self or subtree check in Next. Return the message when a `JavaApiHttpError` with status 400 carries either constant (404 already maps to "Topic not found").
- Mongo branch, non-blank parent: `findOne({ _id, userId }, { projection: { parentTopicId: 1 } })`; return "Topic not found" on a miss.
- If `isSameParent`, do not set `parentTopicId`. Otherwise apply `isSelfParent`, then, when the normalised parent is 24-hex, `isInSubtree` with `find({ userId: new ObjectId(userId), parentTopicId: { $in: idForms(parentIds) } }, { projection: { _id: 1 } })`.
- Otherwise set the normalised parent. `""` still sets `null`; absent and blank leave the field out. The `parentTopicId !== topicId` condition goes away.

`topicFormInput`: drop the `selfId` parameter and its silent omission, so the topic's own id reaches Java. Normalise a non-blank parent; pass `""` and whitespace through unchanged. `createTopic` stores `normalizeParentId`.

The walk's `topic subtree too large` error is left to the existing catch ("Failed to update topic").

## Java (`TopicService`)
- Constants with the same two messages; throw `ApiException(400, ...)`.
- Trim the parent with `JsWhitespace.trim` (`common/JsWhitespace.java`) so it matches JS `trim()`; lowercase via `new ObjectId(p).toHexString()` when `ObjectId.isValid(p)`.
- `update`, non-blank parent: `repo.findById(uid, tid)` (empty gives 404 "Topic not found"). Compare the normalised submitted parent with the normalised `String.valueOf` of the stored value (absent counts as `""`). Equal: leave `parentTopicId` out of the `$set`.
- Otherwise: self check with `equalsIgnoreCase`, then the descendant check.
- Descendant check: `subtree(uid, tid, new Document()).containsKey(new ObjectId(parent))`. The root document is only used by delete, so a placeholder is enough. `MAX_SUBTREE` still throws and yields 500, which Next shows as the generic error.
- `create` uses the same normalisation.
- No `TopicRepository` change: `findById` and `findChildren` are already scoped by userId.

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
With `JAVA_API_TOPICS` on, ship the Java build first. Next no longer checks or drops the self id on that path, and an old Java build ignores only an exact-match self id: it stores a case-variant or padded one, and accepts a descendant parent.

## Feature Flag / Env
None. This is a bug fix, so no new flag despite the usual per-feature convention.
