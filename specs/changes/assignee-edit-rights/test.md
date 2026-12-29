# Test Plan: assignee-edit-rights

Mock Mongo, auth and `@/lib/email`. No real services.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Assignee can edit content | Save succeeds with own id in any spelling; `friendRequests.findOne` not called; fields and completion written; deadline set and removed | app/__tests__/actions.task-assignee.test.ts; TaskControllerTest.java | mongodb, auth, email; repo, users, friends |
| 2 | Assignment untouched, no email | `$set`/`$unset` have no `assignedTo`/`assignedToName`; filter includes `assignedTo`; no email; Java calls `updateAsAssignee`, response has no `notify` | same; MongoTaskRepositoryTest.java | same |
| 3 | Reassign or unassign rejected | Own friend, a stranger and blank each return the creator-only error; no write, no email | actions.task-assignee.test.ts; TaskControllerTest.java | same |
| 4 | Creator keeps ex-friend | No friendship: success, assignment kept, no email; missing user record: id and stored name kept | same two | same |
| 5 | New assignment unchanged | Non-friend rejected; unassign works; existing PR #65 cases pass | existing tests in the same two | same |
| 6 | Stranger rejected | Existing permission error | actions.task-assignee.test.ts; existing `updateMissingTaskIs404ForeignTaskIs409` | same |
| 7 | Read-only assignee in form | Edit as `isCreator: false`: no combobox, name and note shown, submit sends the own id | app/crud/__tests__/page.assignee.test.tsx | `../../actions`, ProtectedRoute, Navigation |
| 8 | Creator sees ex-friend selected | Combobox value and selected label are the current assignee; choosing "Unassigned" still works | same | same |
| 9 | Java mode parity | 422 with creator-only message maps to it, other 422 to friends error; `getTasks` sets `isCreator` in both modes | app/__tests__/task-actions.java.test.ts | fetch, auth |
| 10 | No new env/flags | Review the diff | none | none |

## Reproduction (fails before the fix, passes after)
Add these first and watch them fail:
- Jest: session = assignee, task `createdBy` another user and `assignedTo` = session user, friendship lookup returns null for a self pair; `updateTask` with own id should return `{ success: true }` (today: the friends error).
- Java: `findAccessible` returns that task, `areAcceptedFriends(me, me)` false; `PUT` with own id should be 200 (today: 422).

## Notes
- The race between a creator's reassignment and an assignee's save is covered only by asserting the write filter and update shape; there is no live-database test.
