# Test Plan: topic-name-trim-parity

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | AC1 padded title | Mongo insert/update and the Java request body carry the trimmed title; Java stores it trimmed | app/__tests__/topic-actions.trim.test.ts; TopicControllerTest.java | mongodb, auth, fetch, next/cache, rag ingest; TopicRepository |
| 2 | AC2 whitespace-only title | "Title is required", no write, no fetch; Java 400 for NBSP-only | same two files | same |
| 3 | AC3 non-JS-whitespace title | U+001C, U+0001, U+0085, U+200B are stored unchanged | lib/topics/__tests__/fields.test.ts; TopicTextVectorsTest.java; TopicControllerTest.java | TopicRepository |
| 4 | AC4 description | Input leaving a trailing newline after sanitising is stored without it, Mongo and Java body; Java strips NBSP padding | app/__tests__/topic-actions.trim.test.ts; TopicControllerTest.java | as row 1 |
| 5 | AC5 cap after trim | Exactly 1 MiB plus NBSP padding is accepted; 1 MiB + 1 of content is rejected | TopicControllerTest.java | TopicRepository |
| 6 | AC6 subjectId | NBSP-only: omitted on create and update, both paths; `""` clears; padded is trimmed; U+001C is stored | app/__tests__/topic-actions.trim.test.ts; TopicControllerTest.java | as row 1 |
| 7 | AC7 CV topic | Padded input is stored trimmed; hash equals sha256 of stored value and `isCvTopicUnedited` is true | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb |
| 8 | AC8 report | Finds padded title and description, flags emptyTitle, ignores clean topics, output has no topic text; source has no write calls | scripts/__tests__/report-untrimmed-topics.test.ts | none (pure functions) |
| 9 | AC9 shared vectors | Every vector passes on both sides | fields.test.ts; TopicTextVectorsTest.java | sanitiser not mocked |

Java test files are under `backend/src/test/java/com/denotes/api/topics/`.

## Notes
- The report's `main()` (live connection) is not unit-tested; no test hits a real database.
