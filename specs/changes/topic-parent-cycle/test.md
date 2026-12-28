# Test Plan: topic-parent-cycle

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | AC1 self, Mongo | Stored parent differs; same, uppercase, mixed-case and padded own id (and uppercase `topicId`) give the self message; no `updateOne`, no revalidate or re-index | app/__tests__/topic-actions.parent.test.ts | mongodb, auth, next/cache, rag/ingest |
| 2 | AC2 self, Java on | The own id is sent in the body; Java's 400 self message is returned; no Mongo read or write | app/__tests__/topic-actions.parent.test.ts | fetch, mongodb, auth |
| 3 | AC3 descendant, Mongo | Child, grandchild and uppercase id give the subtree message; no write; every `find` filter has the session `userId` and both id forms | app/__tests__/topic-actions.parent.test.ts | mongodb, auth |
| 4 | AC4 Java API | Changing to self (case variants, padded) or a child/grandchild gives 400 with exact bodies; `update` never called; `findById` and `findChildren` called with the token user | backend/src/test/java/com/denotes/api/topics/TopicControllerTest.java | `TopicRepository` |
| 5 | AC5 mapping | Each Java 400 message is returned as `error`; no Mongo write, no re-index | app/__tests__/topic-actions.parent.test.ts | fetch, auth |
| 6 | AC6 allowed moves | Changing to an unrelated topic, grandparent, sibling or `""` succeeds; absent and whitespace leave the field out | topic-actions.parent.test.ts, TopicControllerTest.java | mongodb / repository |
| 7 | AC7 canonical id | Uppercase padded parent is stored or sent lowercase on create and update; non-hex kept | parent.test.ts, topic-actions.parent.test.ts, TopicControllerTest.java | mongodb, fetch / repository |
| 8 | AC8 loop and cap | Stored loop below the topic terminates; oversize subtree fails with no write (generic error; 500 in Java) | parent.test.ts, topic-actions.parent.test.ts, TopicControllerTest.java | mongodb / repository |
| 9 | AC9 repair | For a topic whose children include its own parent, saving `""` or an outside parent succeeds | topic-actions.parent.test.ts, TopicControllerTest.java | mongodb / repository |
| 9a | AC9a unchanged parent, looped topic | On a topic in a two-topic loop and on a self-parented topic, a title edit that resubmits the stored parent succeeds; the write has the new title and no `parentTopicId`; `find` / `findChildren` never called. Also with stored and submitted ids differing only in case, and with a stored `ObjectId` | topic-actions.parent.test.ts, TopicControllerTest.java | mongodb / repository |
| 10 | AC10 picker and error | Existing exclusion tests still pass; add: a rejected save shows the message | app/topics/__tests__/TopicsEditView.test.tsx | actions |
| 11 | AC11 report | Self-parent and 2- and 3-loops found across string, ObjectId and uppercase forms; each loop once; tail topics, other users and valid chains ignored; ids only; empty message; source has no write calls (same regexes as report-orphan-topics.test.ts) | scripts/__tests__/report-topic-parent-cycles.test.ts | none |
| 12 | AC12 old tests | Self-parent assertions replaced | topic-actions.java.test.ts, TopicControllerTest.java | as existing |
| 13 | AC13 no env/flag | Checked by review of the diff | none | none |
| - | Parity | `TopicService.java` contains both TS message constants verbatim | lib/topics/__tests__/parent.test.ts | none (reads source) |

## Notes
- AC13 is verified by review only.
- Mongo is mocked in Jest and the repository in JUnit; no real database, so query behaviour against stored data is not exercised.
- Concurrent updates are a stated non-goal and are not tested.
