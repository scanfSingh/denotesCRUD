# Signoff: assignee-id-email-compare

Generated: 2026-12-29T03:59:18Z
Branch: fix/assignee-id-email-compare (reviewed at a376ecb against origin/main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | Last line (gates only) ticked by the reviewer after the gates ran, as the task asked |
| 2 Spec conformance | pass | Changed files match Impacted Files |
| 3 Acceptance criteria | pass | See below |
| 4 Safety and hygiene | pass | Session checks, `canUpdate` and repository filters unchanged; no email, env or flag changes |
| 5 Jest | pass | 346 suites, 4044 tests |
| 6 Type-check and build | pass | `tsc --noEmit` and `npm run build` exit 0 |
| Backend `./gradlew test --rerun-tasks` | pass | 212 tests, 0 failures, 0 errors, 0 skipped |

## Acceptance Criteria
- [x] Upper or mixed case of the current assignee sends no email — `app/actions.ts:763-764`, `TaskService.java:102-104`; tests `actions.task-assignee.test.ts:76`, `TaskControllerTest.java:311`
- [x] Padded id saves and sends no email — `lib/tasks/assignee.ts:6`, `TaskService.java:135`; same tests
- [x] Stored-as-string assignee sends no email — `app/actions.ts:763`, `TaskService.java:146-150`; tests `actions.task-assignee.test.ts:83`, `TaskControllerTest.java:311`
- [x] Own id in any spelling sends no email — `app/actions.ts:523,764`, `TaskService.java:58,102`; tests `actions.task-assignee.test.ts:92`, `TaskControllerTest.java:323`
- [x] A new friend still gets exactly one email with the same content — `app/actions.ts:523-536,764-780`; tests `actions.task-assignee.test.ts:105,111`, `TaskControllerTest.java:342`
- [x] Stored `assignedTo` is an ObjectId — `app/actions.ts` (`new ObjectId(assignedToId)` in create and update), `TaskService.java:137`; asserted in both suites
- [x] Blank means unassigned; malformed fails as before — `app/actions.ts:459,673`, `TaskService.java:135-137`; tests `actions.task-assignee.test.ts:124,134`, `TaskControllerTest.java:121,360`
- [x] Java mode sends the normalised id, and Java normalises independently — `app/actions.ts:403-404`, `TaskService.java:134-137`; test `task-actions.java.test.ts:131`
- [x] No new env vars or flags; `lib/email.ts` unchanged — diff review

## Known issues
- Pre-existing: `TaskControllerTest` uses the deprecated `ContentResultMatchers.json(String,boolean)` (line 189 here, line 188 on origin/main).
- Mixed case is covered by the `/i` match plus lower-casing; the tests only send all upper-case.
- Out of scope (proposal non-goals): an assignee who did not create the task being unable to save it, and two simultaneous saves each sending the email.
