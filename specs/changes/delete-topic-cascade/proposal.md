# Proposal: delete-topic-cascade

## Problem Statement
Deleting a topic leaves its subtopics (and their notes) behind. `deleteTopic` (Mongo path in `app/actions.ts`, and the Java `TopicService.delete` / `MongoTopicRepository.unsetParentReferences`) runs a "parent cleanup" query that matches `parentTopicId` as an `ObjectId`, but `parentTopicId` is **stored as a string** on create and update (both runtimes). The query never matches, so children keep a dangling `parentTopicId`, vanish from the tree (`buildTree` treats a missing parent as a root only when the parent id is absent from the map, so they show as roots with stale ids) and any notes attached to the removed topic keep a dead `topicId`. The Java side documents this as a deliberately pinned parity quirk (`MongoTopicRepository.unsetParentReferences` comment, `MongoTopicRepositoryTest.cascadeFiltersPinned`); that pin is now to be reversed on both sides.

Note on intent: today's code, if it matched, would *unset* the parent (promote children to roots), not delete them. The requested behaviour is a real cascade delete of the whole subtree. This is a deliberate semantic change, called out in the UI confirm text.

## Goals
- Deleting a topic deletes every descendant topic (recursive, any depth), all scoped to the session user.
- Match `parentTopicId` in both string and ObjectId forms so existing and legacy data is handled.
- Remove dependent data of every deleted topic: notes pointing at it (`notes.topicId`), `linkedTopics` references from other topics, and the deleted ids from the user's `sharedTopics.topicIds`. Personal RAG vectors are rebuilt by the existing `scheduleUserContentReindex`.
- Keep TS and Java behaviour identical, and update the pinning tests on both sides to assert the corrected behaviour.
- Provide a read-only report script for orphans that already exist in data (no deletion code).

## Non-Goals
- No automatic cleanup of existing production orphans; the script only reports. Any deletion needs owner approval and a separate change.
- No new env vars or feature flags; `JAVA_API_TOPICS` behaviour is unchanged (same endpoint `DELETE /api/v1/topics/{id}`, same 404 semantics).
- Not changing how `parentTopicId` is written (stays a trimmed string); no data migration.
- `deleteUneditedCvTopics` in `lib/jobReady/cvTopicStore.ts` has the same string/ObjectId mismatch in its `$unset parentTopicId` step. Out of scope here; flagged as a follow-up.
- Subject deletion, note deletion and friend/share flows unchanged.
- Tasks do not reference topics (no `topicId` on tasks; verified by grep), so nothing to clean there.

## Acceptance Criteria
- [ ] With A > B > C (parent ids stored as strings), deleting A removes A, B and C; none remain in the user's topic list.
- [ ] Children whose `parentTopicId` is stored as an ObjectId (legacy) are also deleted.
- [ ] Siblings and unrelated topics of the same user are untouched; no topic or note owned by another user is read-modified or deleted (every query filters on `userId`).
- [ ] A parent cycle in data (A.parent=B, B.parent=A) terminates and deletes both without looping.
- [ ] Notes whose `topicId` (string or ObjectId form) equals any deleted topic id are deleted; notes of other topics and notes with no topic remain.
- [ ] Surviving topics no longer contain any deleted id in `linkedTopics`.
- [ ] The user's `sharedTopics` records no longer list deleted ids in `topicIds`.
- [ ] Deleting a non-existent or other user's topic id returns `{ success: false, error: "Topic not found" }` (Java 404) and deletes/modifies nothing (existence is checked before any cascade write).
- [ ] CV-generated topics anywhere in the deleted subtree each leave a dismissed-CV-key tombstone (previously only the root did); a failed tombstone write is logged and does not fail the delete.
- [ ] `revalidatePath("/topics")` and `scheduleUserContentReindex(userId)` still run once after a successful delete (Next side, both Mongo and Java mode); Java code does not call them.
- [ ] The delete confirmation in the topics edit view names the number of subtopics that will also be deleted (and notes), and the selection is cleared if the open topic was inside the deleted subtree.
- [ ] Java `DELETE /api/v1/topics/{id}` performs the same cascade and keeps returning `{}` or `{source,cvKey}` for the root, plus a `cvKeys` array of every deleted CV topic key; Next uses `cvKeys` for tombstones (falling back to `source/cvKey` if absent).
- [ ] The old tests that pin the mismatch (`MongoTopicRepositoryTest.cascadeFiltersPinned` asserting an ObjectId match, the "parity quirk" comment) are replaced with tests asserting the corrected behaviour; no test asserts the buggy no-op.
- [ ] `node scripts/report-orphan-topics.js` (dry-run, read-only) prints counts and ids of: topics whose parent is missing for the same user, notes whose topic is missing, and shared ids with no topic; exits 0; contains no write operations.
- [ ] No new env vars, feature flags, or `NEXT_PUBLIC_*` additions.

## Background
- `createTopic` (`app/actions.ts` ~line 974) stores `parentTopicId` as `.trim()` string; `updateTopic` (~1141) same, and `null` when cleared. Java: `MongoTopicRepository.insert` appends the string, `TopicService.update` sets string or `null`. Reads convert with `parentTopicId?.toString()` so both shapes read back as strings (the legacy ObjectId shape is tolerated on read but its existence in production data is unverified; the spec handles both).
- `notes.topicId` is also stored as a trimmed string (`createNote` ~2049, Java `MongoNoteRepository.insert`). `audio/process` route can emit `null`.
- Topic "links" are the `linkedTopics` ObjectId array on topic documents (`linkTopics` / Java `MongoTopicLinkRepository`); there is no separate links collection.
- `sharedTopics.topicIds` is an ObjectId array, `sharedBy`/`sharedWith` ObjectIds (`shareTopics`, `app/actions.ts` ~1690-1775). Java has no access today but shares the same database.
- RAG: `ingestUserContent` clears and rebuilds the user's whole vector namespace, so a reindex after delete removes vectors for deleted topics and notes. No per-topic vector delete is needed.
- UI: `lib/topics/tree.ts#getDescendantIds` already computes a client-side descendant set; `TopicsEditView.handleDelete` currently shows a generic confirm. `TopicsEditView` is the only caller of `deleteTopic`.
- Current Mongo path: `findOne` (for CV tombstone), pull `linkedTopics`, no-op parent unset, `deleteOne`. Java `TopicService.delete`: `findById`, `pullLinkedTopic`, `unsetParentReferences`, `delete`.
