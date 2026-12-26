# Test Plan: unedited-cv-topic-cleanup

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Descendants deleted recursively | Child (string parent) and grandchild (ObjectId parent) are in the `deleteMany` ids; a cycle terminates | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb, rag ingest |
| 2 | Kept subtrees preserved | Edited CV topic and its child are in no delete filter or note delete | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb, rag ingest |
| 3 | Kept topic detached | `$unset parentTopicId` targets only the kept CV topic whose parent is deleted | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb, rag ingest |
| 4 | Descendant notes deleted | `notes.deleteMany` `$in` holds both forms of descendant ids | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb, rag ingest |
| 5 | CV topic notes kept | `notes.updateMany` sets `topicId: null` for CV ids, including a nested CV topic, which is absent from `notes.deleteMany` | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb, rag ingest |
| 6 | Links and shares cleaned | Both `$pull` filters hold CV and descendant ObjectIds | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb, rag ingest |
| 7 | No tombstones | `addDismissedCvKey` is not called and no `jobReadyState` write occurs | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb, stateStore |
| 8 | Subject emptiness | `countDocuments` `$in` has string and ObjectId; kept when count > 0, removed when 0 | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb |
| 9 | User scoping | Every filter carries the session `userId` or `sharedBy` | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb |
| 10 | Result and reindex | `removed`/`kept` count CV topics only; one reindex | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb, rag ingest |
| 11 | Nothing unedited | No topic, note or share write; no reindex | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb, rag ingest |
| 12 | Dialog warning with counts | Selecting the delete radio shows the text with numbers and correct plurals; absent for "Keep all" | app/profile/__tests__/CvSection.test.tsx | job-ready actions |
| 13 | Loading or failed counts | The warning without numbers is shown when the action is pending or fails | app/profile/__tests__/CvSection.test.tsx | job-ready actions |
| 14 | Counts read only and authorised | Count function performs no write and matches the delete's ids; action returns Unauthorized or Disabled without reading | app/__tests__/job-ready-actions.test.ts | store, auth, flags |

## Notes
- Criterion 14: the read-only and matching-ids assertions belong in lib/jobReady/__tests__/cvTopicStore.test.ts; auth and flag gating in app/__tests__/job-ready-actions.test.ts.
- The mocked tests assert query filters and updates, not real Mongo matching.
- Existing `deleteUneditedCvTopics` tests keep their removed/kept expectations.
