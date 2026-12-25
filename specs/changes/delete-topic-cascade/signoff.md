# Signoff: delete-topic-cascade

Generated: 2026-12-25T04:19:11Z
Branch: fix/delete-topic-cascade (reviewed at a17ad7a, diff vs origin/main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All items ticked |
| 2 Spec conformance | pass | Matches design.md; TS and Java use the same order and filters |
| 3 Acceptance criteria | pass | See below; no tests removed or skipped, the old pin was replaced with corrected assertions |
| 4 Safety and hygiene | pass | Session checked; every query scoped by user; no secrets, flags or env vars added |
| 5 Jest | pass | 312 suites, 3657 tests |
| 6 Type-check and build | pass | `tsc --noEmit` and `npm run build` exit 0 |
| Java | pass | `./gradlew cleanTest build`: 198 tests, 0 failures, 0 skipped |
| Infra Jest | not run | `infra/` unchanged |

## Acceptance Criteria
- [x] A > B > C removed: `app/actions.ts:1228`, `app/actions.ts:1251`; `TopicService.java:76-83`. Tests `actions.deleteTopic-tombstone.test.ts:130`, `TopicControllerTest.java:145`
- [x] Legacy ObjectId parents: `lib/topics/cascade.ts:14`, `MongoTopicRepository.java:74`. Tests `cascade.test.ts:14`, `MongoTopicRepositoryTest.java:124`
- [x] Siblings and other users untouched: `app/actions.ts:1232-1251`, `MongoTopicRepository.java:74-97`. Same tests, which assert `userId`/`sharedBy`
- [x] Parent cycle terminates: `lib/topics/cascade.ts:34`, `TopicService.java:102`. Tests `cascade.test.ts:42`, `actions.deleteTopic-tombstone.test.ts:168`, `TopicControllerTest.java:162`
- [x] Notes deleted (string and ObjectId): `app/actions.ts:1245`, `MongoTopicRepository.java:86`. Tests `actions.deleteTopic-tombstone.test.ts:130`, `MongoTopicRepositoryTest.java:147`
- [x] `linkedTopics` cleaned: `app/actions.ts:1241-1244`, `TopicService.java:80`. Tests `actions.deleteTopic-tombstone.test.ts:130`, `MongoTopicRepositoryTest.java:137`
- [x] `sharedTopics.topicIds` cleaned: `app/actions.ts:1246-1249`, `TopicService.java:82`. Tests `actions.deleteTopic-tombstone.test.ts:130`, `MongoTopicRepositoryTest.java:157`
- [x] Missing or foreign topic writes nothing: `app/actions.ts:1220-1226`, `TopicService.java:76`. Tests `actions.deleteTopic-tombstone.test.ts:87`, `TopicControllerTest.java:182`
- [x] CV tombstones for the subtree, failures logged only: `app/actions.ts:1173`, `app/actions.ts:1257`. Tests `actions.deleteTopic-tombstone.test.ts:99`, `:109`
- [x] Revalidate and reindex once on the Next side: `app/actions.ts:1200-1201`, `1262-1263`; none in Java. Tests `actions.deleteTopic-tombstone.test.ts:130`, `topic-actions.java.test.ts:180`
- [x] Confirm text and selection clearing: `app/topics/TopicsEditView.tsx:328-343`. Tests `TopicsEditView.test.tsx:236`, `:248`, `:260`
- [x] Java response and `cvKeys` fallback: `TopicService.java:71-96`, `app/actions.ts:1198`. Tests `TopicControllerTest.java:129`, `:145`, `topic-actions.java.test.ts:171`, `:180`
- [x] Buggy pins replaced: grep for the old names and quirk comments returns nothing
- [x] Orphan report is read-only: `scripts/report-orphan-topics.js:22`, `:86`. Tests `report-orphan-topics.test.ts:27`, `:66`. Also run against a stub driver: exit 0
- [x] No new env vars, flags or `NEXT_PUBLIC_*`: confirmed by diff

## Known issues
- The orphan report has not been run against a real database.
- Tests mock Mongo; no end-to-end delete against a real database was run.
- With `JAVA_API_TOPICS` on, the Java build must be deployed before or with the Next change, otherwise only the single topic is deleted (noted in FEATURE_FLAGS.md).
- Follow-up, out of scope per proposal: `deleteUneditedCvTopics` in `lib/jobReady/cvTopicStore.ts` has the same string/ObjectId mismatch.
