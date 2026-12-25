# Tasks: delete-topic-cascade

## Implementation Checklist
- [x] Add `lib/topics/cascade.ts` with `idForms`, `collectSubtree` (BFS, visited set, cap) and its unit tests `lib/topics/__tests__/cascade.test.ts`
- [x] Extend `javaDeleteTopic` return type with optional `cvKeys` in `lib/javaApi/topicsClient.ts` and update `topicsClient.test.ts`
- [ ] Java: update `TopicRepository` interface (findChildren, pullLinkedTopics, deleteNotes, pullSharedTopics, deleteMany; remove `unsetParentReferences`)
- [ ] Java: implement the new methods in `MongoTopicRepository` (string + ObjectId matching, `userId` on every filter, remove the "quirk" comment)
- [ ] Java: rewrite `TopicService.delete` (existence check first, BFS with visited set and cap, cascade order, `cvKeys`)
- [ ] Java: confirm `TopicController` serialises `cvKeys`; adjust if it copies only `source`/`cvKey`
- [ ] Java: replace `cascadeFiltersPinned` and update `deleteCascadesInOrderAndReturnsCvInfo`; add new cascade tests in `MongoTopicRepositoryTest` / `TopicControllerTest`
- [ ] Next: rewrite the Mongo path of `deleteTopic` in `app/actions.ts`; Java path tombstones from `cvKeys`
- [ ] Update `app/__tests__/actions.deleteTopic-tombstone.test.ts` and `app/__tests__/topic-actions.java.test.ts`
- [ ] UI: update `TopicsEditView.handleDelete` (confirm text with descendant count, clear selection for subtree) and its tests
- [ ] Add `scripts/report-orphan-topics.js` (read-only, exported `findOrphans`) and `scripts/__tests__/report-orphan-topics.test.ts`; check `jest.config` picks up `scripts/__tests__` (adjust `testMatch`/roots only if needed)
- [ ] Add `topics:orphans` npm script
- [ ] Docs: note the cascade and the report script in QUICK_START.md / FEATURE_FLAGS.md (no new vars); update `denotes-project` SKILL.md layout line if scripts are listed

## Notes
- Order: TS helper -> client wrapper -> Java repo/service/tests -> Next action/tests -> UI -> script -> docs.
- Keep TS and Java step order identical: existence check, collect subtree, pull linkedTopics, delete notes, pull sharedTopics, delete topics, then tombstones (Next side acts on returned/collected cv keys).
- Java and Next must agree on string AND ObjectId matching for `parentTopicId` and `notes.topicId`; there are no shared JSON vectors for topics, so parity is kept by mirrored tests (same scenarios in both suites, listed in test.md).
- Java tests run with `./gradlew test` in `backend/`; Jest never touches real Mongo/Upstash.
- `backend/` and `infra/cdk.out` copies: do not edit `infra/cdk.out`.
