# Signoff: java-core-data-slice

Generated: 2026-12-15T18:36:52Z
Branch: feature/java-core-data-slice

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All 22 tasks ticked |
| 2 Spec conformance | pass | Files match design.md Impacted Files; no stubs |
| 3 Acceptance criteria | pass | Cited below; tests assert behaviour |
| 4 Safety and hygiene | pass | No secrets, no console.log, no build output committed, no task/name/email logging in new Java code; worktree clean |
| 5 Jest | pass | 311 suites, 3643 tests |
| 6 tsc and build | pass | tsc exit 0; npm run build exit 0; `./gradlew clean build` BUILD SUCCESSFUL, daemon stopped |

## Acceptance Criteria
- [x] Registry, env names, truth table, independence: `lib/javaApi/config.ts:15-20,85-95`; `lib/javaApi/__tests__/config.test.ts`
- [x] Every Java query scoped by token userId (tasks `MongoTaskRepository.java:42-110`, subjects `MongoSubjectRepository.java:48-80`, links `MongoTopicLinkRepository.java:25-42`); only unscoped query is the projection-only `exists` (`MongoTaskRepository.java:76`), called only after a scoped miss (`TaskService.java:missOrForbidden`); writes repeat the scope
- [x] FriendshipLookup exact `$or` both directions, caller from token: `MongoFriendshipLookup.java:20-26`; `MongoFriendshipLookupTest`
- [x] Writes never fall back once sent, reads fall back: `app/actions.ts` Java branches (e.g. createTask, deleteTask, getTasks); `app/__tests__/*-actions.java.test.ts`
- [x] 409/422 mapped to exact messages: `app/actions.ts` updateTask/deleteTask/toggleTask/createTask
- [x] Subject delete order, non-24-hex to Mongo: `MongoSubjectRepository.java:70-80`, `app/actions.ts` deleteSubject
- [x] Task update $unset merge, toggle, notify rules: `MongoTaskRepository.java:84-100`, `TaskService.java`
- [x] Self-link raw string compare in Next: `app/actions.ts` linkTopics
- [x] Public-name vectors asserted by Jest and JUnit: `lib/privacy/__tests__/publicNameVectors.test.ts`, `PublicNamesVectorsTest.java`
- [x] Log redaction test: `LogRedactionTest.java` taskBodyNamesAndEmailsAreNotLogged
- [x] Docs incl. deploy-order warning: `FEATURE_FLAGS.md`, `backend/README.md`, `QUICK_START.md`, SKILL.md; roadmap test

## Known issues
- Case-sensitive title sort and createdAt tie order are asserted only as driver sort specs (recorded gap in test.md Notes).
- Existing tests touched beyond the owner-approved set, additively only: `java-backend-docs.test.ts` (extra env names expected), `java-roadmap.test.ts` (new describe), `LogRedactionTest`/`JwtSecurityTest` (new cases and mocks). No assertion removed or weakened.
- Deploy order matters: Java build must be live before Next is merged if JAVA_API_ENABLED is already true.
