# Design: delete-topic-cascade

## Approach
Compute the subtree first, then delete dependents, then delete the topics, all keyed by the session `userId`.

1. Verify the root exists for the user (`findOne {_id, userId}`); if not, return "Topic not found" without any write.
2. Collect descendant ids with an iterative breadth-first walk: starting with the frontier `[rootId]`, query `topics.find({ userId, parentTopicId: { $in: [...frontier as strings, ...frontier as ObjectIds] } }, projection {_id, source, cvKey})`, add unseen ids to a visited set, repeat until the frontier is empty. The visited set makes cycles terminate; a hard cap (e.g. 10,000 ids) aborts with an error rather than loop. Ids are compared as strings internally.
3. With `ids` = root + descendants (ObjectIds, plus their string forms):
   - `topics.updateMany({userId, linkedTopics: {$in: ids}}, {$pull: {linkedTopics: {$in: ids}}})`
   - `notes.deleteMany({userId, topicId: {$in: [...idStrings, ...idObjectIds]}})`
   - `sharedTopics.updateMany({sharedBy: userId, topicIds: {$in: ids}}, {$pull: {topicIds: {$in: ids}}})` (records left with empty `topicIds` are left as-is; harmless and matches current share semantics)
   - `topics.deleteMany({userId, _id: {$in: ids}})`; the root must have matched, otherwise "Topic not found".
4. Tombstone every CV topic in `ids` (`source === "cv"` with string `cvKey`), best effort.
5. `revalidatePath("/topics")`, `scheduleUserContentReindex(userId)` (Next only).

Dependents are deleted before topics so a partial failure leaves a retryable state (topic still present, user can delete again) rather than new orphans. Operations are idempotent. No transaction (standalone/Atlas shared tier assumptions; consistent with the rest of the codebase).

Recursive delete is chosen because the UI renders a nested tree and "Add subtopic" is a first-class action; leaving grandchildren attached to a deleted parent is exactly the orphan bug. The confirm dialog is updated so the destructive scope is explicit.

Java mirrors this in `TopicService.delete` using new repository methods; TS and Java use the same order, filters and semantics. The Java response gains `cvKeys` (additive, backward compatible).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/topics/cascade.ts | add | Pure helpers: `idForms(ids)`, `collectSubtree(findChildren, rootId)` BFS with visited set and cap; unit-testable without Mongo |
| app/actions.ts | modify | `deleteTopic` Mongo path (~1204-1252) rewritten per Approach; Java path (~1181-1202) tombstones from `removed.cvKeys` |
| lib/javaApi/topicsClient.ts | modify | `javaDeleteTopic` return type adds optional `cvKeys?: string[]` |
| lib/javaApi/__tests__/topicsClient.test.ts | modify | Cover `cvKeys` passthrough |
| app/topics/TopicsEditView.tsx | modify | `handleDelete` (~325): confirm text with descendant count via `getDescendantIds`; clear selection if selected topic is in the subtree |
| backend/src/main/java/com/denotes/api/topics/TopicRepository.java | modify | Replace `unsetParentReferences` with `findChildren(userId, parentIds)` ; add `pullLinkedTopics(userId, ids)`, `deleteNotes(userId, ids)`, `pullSharedTopics(userId, ids)`, `deleteMany(userId, ids)` (keep `delete` and `findById`) |
| backend/src/main/java/com/denotes/api/topics/MongoTopicRepository.java | modify | Implement above; remove the "do not correct" comment; `parentTopicId` and `notes.topicId` matched with `in(strings + ObjectIds)` |
| backend/src/main/java/com/denotes/api/topics/TopicService.java | modify | `delete` does BFS (visited set, cap), cascade in the same order, returns `source/cvKey` for root plus `cvKeys` |
| backend/src/main/java/com/denotes/api/topics/TopicController.java | verify/modify | Response map passes `cvKeys` through (JSON array) |
| backend/src/test/java/com/denotes/api/topics/MongoTopicRepositoryTest.java | modify | Replace `cascadeFiltersPinned` with corrected-filter tests (see test.md) |
| backend/src/test/java/com/denotes/api/topics/TopicControllerTest.java | modify | `deleteCascadesInOrderAndReturnsCvInfo` updated to the new repo calls/order; add subtree, cycle, 404-no-writes, cvKeys tests |
| app/__tests__/actions.deleteTopic-tombstone.test.ts | modify | Mock gains `find`, `deleteMany`, notes/sharedTopics collections; per-subtree tombstone assertions |
| app/__tests__/topic-actions.java.test.ts | modify | Java-mode delete tests use `cvKeys`; Mongo-off path uses `deleteMany` |
| lib/topics/__tests__/cascade.test.ts | add | Helper tests |
| app/topics/__tests__/TopicsEditView.test.tsx | modify | Confirm text and selection-clear tests |
| scripts/report-orphan-topics.js | add | Read-only report; exports pure `findOrphans(topics, notes, shares)` for tests |
| scripts/__tests__/report-orphan-topics.test.ts | add | Tests `findOrphans` and a source scan for absence of write ops |
| package.json | modify | Add `"topics:orphans": "node scripts/report-orphan-topics.js"` |
| FEATURE_FLAGS.md / QUICK_START.md | modify | Short note: delete cascades to subtopics/notes; how to run the orphan report (no new vars) |

## Data Model
No schema change. Collections touched on delete: `topics` (`parentTopicId` string or ObjectId, `linkedTopics` ObjectId[], `userId` ObjectId), `notes` (`topicId` string, legacy ObjectId tolerated), `sharedTopics` (`topicIds` ObjectId[], `sharedBy` ObjectId). `rag` vectors rebuilt by reindex.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `deleteTopic(topicId)` (server action) | Yes (`getCurrentUserId`) | topic id string | `{success:true}` or `{success:false,error}` ("Unauthorized", "Topic not found", "Failed to delete topic") - unchanged shape |
| `DELETE /api/v1/topics/{id}` (Java) | Yes (service JWT, `sub` = user id) | path id | `200 {}` or `{source:"cv",cvKey,...,cvKeys:[...]}` (cvKeys present whenever any CV topic was removed); 404 `{error:"Topic not found"}` |
| `scripts/report-orphan-topics.js` | n/a (operator, uses `MONGODB_URI`) | optional `--user <id>` | stdout report; read-only |

## UI
`TopicsEditView` (client component, already `"use client"`): `handleDelete` computes `getDescendantIds(topicId, topics)` and uses `confirm("Delete this topic and its N subtopic(s)? Notes attached to them will also be deleted. This cannot be undone.")` (singular/plain text when N = 0 and no mention of subtopics, but still mentions attached notes). After success, if `selectedTopic` is the deleted topic or in the descendant set, clear selection and form. The note count is not fetched (not available client-side); text says "notes attached" generically. No other UI change; read-only views have no delete.

## Feature Flag / Env
None. `JAVA_API_TOPICS` routing unchanged. No new env vars (script reuses existing `MONGODB_URI`; documented in QUICK_START.md).

### Orphan report script details
Loads `.env.local` like `scripts/ingest-rag-content.js`, connects with `MONGODB_URI`, reads `topics`, `notes`, `sharedTopics` (projection only), and prints per user: topics whose parent (string or ObjectId) is not an existing topic of the same user, notes whose `topicId` is not an existing topic of the same user, shared ids not matching any topic of `sharedBy`. Prints ids only (no titles/content). Contains no insert/update/delete calls; deleting orphans is explicitly out of scope and requires owner approval.
