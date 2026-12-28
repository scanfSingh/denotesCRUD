# Test Plan: linktopics-self-link-case

`A` and `B` are lowercase hex ids containing letters. `TS` = `app/__tests__/topic-link-actions.java.test.ts`. `JT` = `backend/src/test/java/com/denotes/api/topiclinks/TopicLinkControllerTest.java`.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | AC1 Mongo self-link rejected | `(A, A.toUpperCase())`, the reverse, and a mixed-case pair return the self-link message; no `updateOne`, no revalidate | TS | mongodb, auth, next/cache |
| 2 | AC2 Java-mode self-link rejected | Same pairs with the switch on: self-link message, `fetch` not called (replaces "quirk 16") | TS | auth, fetch |
| 3 | AC3 Java API rejects | POST `(A, A)`, `(A, upper A)`, `(upper A, A)`: 400 with the message; `owns` and `addLink` never called (replaces `uppercaseHexSelfLinkIsNotFixedInJava`) | JT | `TopicLinkRepository` |
| 4 | AC4 ids lowercased | Uppercase `(A, B)`: POST body and DELETE path are lowercase; Mongo filters and updates receive lowercase ids; success. Java: uppercase distinct ids give `addLink(user, a, b)` and `addLink(user, b, a)` | TS, JT | as above |
| 5 | AC5 no duplicate | `linkTopics(A, B)` then `linkTopics(A, B.toUpperCase())`: every write is `$addToSet` with identical ids. Java: the two POSTs call `addLink` with equal `ObjectId`s | TS, JT | as above |
| 6 | AC6 self-link removable | `unlinkTopics(A, A.toUpperCase())` succeeds and pulls `A` from `A` (Mongo); Java mode sends the DELETE. `DELETE /{A}/{A}` returns 204 and calls `removeLink(user, a, a)` | TS, JT | as above |
| 7 | AC7 report | Finds self-links stored as `ObjectId`, string and uppercase string; ignores normal links and missing `linkedTopics`; groups by user; output has no titles; empty message; source contains no write calls (same regexes as `scripts/__tests__/report-orphan-topics.test.ts`) | `scripts/__tests__/report-topic-self-links.test.ts` | none (pure functions) |
| 8 | AC8 quirk tests gone | Rows 2 and 3 replace the old tests | TS, JT | n/a |
| 9 | AC9 no new env var or flag | Reviewer checks the diff; existing docs tests still pass | n/a | n/a |

## Existing tests to keep passing
- TS: off-switch, bad-secret, 404/400 mapping, no-fallback and unauthenticated cases. `linkTopics("bad", B)` must still give the generic failure.
- JT: `linkAddsBothDirectionsInOrder`, `linkIsIdempotentOnRepeat`, `foreignOrMissingTopicIs404WithNoWrite`, `invalidIdIs400BeforeAnyWrite`, `unlinkPullsBothDirectionsAndSucceedsWithoutExistenceCheck`.
- `scripts/__tests__/report-orphan-topics.test.ts`.

## Notes
- The `--user` argument handling and the live query in `main` are not unit-tested (as with the orphan report); the reviewer reads the code and records this as a gap.
- The existing `ObjectId` mock keeps the raw string, so it can assert the lowercasing; it does not prove real `ObjectId` or `$addToSet` semantics.
