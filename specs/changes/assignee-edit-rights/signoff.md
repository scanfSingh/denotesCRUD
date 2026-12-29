# Signoff: assignee-edit-rights

Generated: 2026-12-29T04:46:00Z
Branch: fix/assignee-edit-rights (a3fd4f3, base origin/main b93b806)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | Last line (gates only) ticked by the reviewer at the caller's request after the gates passed |
| 2 Spec conformance | pass | Changes match the design's Impacted Files; no stubs |
| 3 Acceptance criteria | pass | 10/10; only change to an existing test is the fixture fix named in tasks.md |
| 4 Safety and hygiene | pass | Session and participant checks unchanged; no new env vars, secrets or debug output |
| 5 Jest | pass | 347 suites, 4064 tests |
| 6 Type-check and build | pass | `npx tsc --noEmit` and `npm run build` exit 0 |
| Java | pass | `./gradlew test --rerun-tasks`: 218 tests, 0 failures |

## Acceptance Criteria
Test files: A = app/__tests__/actions.task-assignee.test.ts, J = app/__tests__/task-actions.java.test.ts, P = app/crud/__tests__/page.assignee.test.tsx, C = backend/src/test/java/com/denotes/api/tasks/TaskControllerTest.java.

- [x] 1. Assignee edits content without any friendship — `app/actions.ts:715`, `TaskService.java:101-104`; A:151, C:262
- [x] 2. Assignment untouched, no email — `app/actions.ts:766-777`, `MongoTaskRepository.java:104-113`; A:151, A:170, MongoTaskRepositoryTest
- [x] 3. Reassign or unassign rejected — `app/actions.ts:708`, `TaskService.java:102`; A:185, C:275
- [x] 4. Creator keeps ex-friend or missing user — `app/actions.ts:716-738`, `TaskService.java:107-109,158`; A:203, A:212, C:294
- [x] 5. New assignment rules and PR #65 emails unchanged — `app/actions.ts:716-730,786`, `TaskService.java:117`; A:111, A:223
- [x] 6. Non-participants refused — `app/actions.ts:700`, `TaskService.java:94`; A:193, C:174
- [x] 7. Read-only assignee in form — `app/crud/page.tsx:603`; P:43
- [x] 8. Ex-friend assignee selected for creator — `app/crud/page.tsx:618`; P:51, P:61
- [x] 9. Java parity and message mapping — `app/actions.ts:565,664`, `TaskService.java:97-122`; J:187, J:195, C:262-294
- [x] 10. No new env vars or flags; `lib/email.ts` unchanged — diff

## Known issues
- Not part of this change: assignees still see a Delete button that always fails.
- Pre-existing non-goal, now reachable by assignees: the edit form refills the deadline from `toISOString()`, so a save in a non-UTC time zone can shift it (`app/crud/page.tsx`, `handleEdit`).
- With `JAVA_API_TASKS` on, assignee saves keep failing until the new Java build is deployed.
