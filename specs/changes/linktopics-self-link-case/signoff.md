# Signoff: linktopics-self-link-case

Generated: 2026-12-28T09:11:21Z
Branch: fix/linktopics-self-link-case (reviewed at c459a5e, diff against origin/main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | 11/11 ticked |
| 2 Spec conformance | ✅ | Changed files match the design's Impacted Files |
| 3 Acceptance criteria | ✅ | See below |
| 4 Safety & hygiene | ✅ | Session check precedes the new code; report script is read-only, ids only; no new env vars |
| 5 Jest | ✅ | 321 suites, 3735 tests passed |
| 6 Type-check and build | ✅ | `tsc --noEmit`, `npm run build`, and `./gradlew clean build` (200 tests, 0 failures, 0 skipped) all exit 0 |

## Acceptance Criteria
- [x] AC1 Mongo self-link rejected in any case — `app/actions.ts:1282-1286`; test `app/__tests__/topic-link-actions.java.test.ts:112`
- [x] AC2 Java mode rejects with no request — `app/actions.ts:1282-1286` (above the Java/Mongo split); test `topic-link-actions.java.test.ts:166`
- [x] AC3 Java API returns 400 and writes nothing — `backend/src/main/java/com/denotes/api/topiclinks/TopicLinkService.java:24`; test `TopicLinkControllerTest.java:52`
- [x] AC4 Ids lowercased for link and unlink — `app/actions.ts:1282-1283`, `:1348-1349`; tests `topic-link-actions.java.test.ts:118`, `:172`, `TopicLinkControllerTest.java:64`
- [x] AC5 No duplicate on relink — `$addToSet` in `app/actions.ts` and `MongoTopicLinkRepository.java:35`; tests `topic-link-actions.java.test.ts:130`, `TopicLinkControllerTest.java:64`
- [x] AC6 Self pair can still be unlinked — `app/actions.ts:1339` onwards (no self check); tests `topic-link-actions.java.test.ts:139`, `:180`, `TopicLinkControllerTest.java:73`
- [x] AC7 Read-only report — `scripts/report-topic-self-links.js`; test `scripts/__tests__/report-topic-self-links.test.ts`
- [x] AC8 No test asserts a case-variant self-link succeeds — old "quirk 16" and `uppercaseHexSelfLinkIsNotFixedInJava` tests replaced
- [x] AC9 No new env var or flag — diff checked

## Known issues
- `--user` handling and the live query in the report's `main` are not unit-tested (gap recorded in `test.md`). The invalid `--user` error exit was run by hand; no real database was queried.
- The five follow-up sites listed in `proposal.md` are unchanged by design.
