# Design: assignee-edit-rights

## Approach
`updateTask` (Mongo) and `TaskService.update` (Java) decide two things after the existing permission check: is the caller the creator, and is the submitted assignee the stored one (both normalised).

| Caller | Submitted assignee | Result |
| ------ | ------------------ | ------ |
| creator | unchanged, non-empty | no friend check; keep the assignment; no email |
| creator | changed or empty | as today |
| assignee only | unchanged | write content only; never write the assignment |
| assignee only | different or empty | reject |

Order stays: title, task lookup, permission, assignee rule, write.

An assignee's write does not touch `assignedTo`/`assignedToName`, so a save racing with a reassignment by the creator cannot undo it. The write filter also requires the assignment to still be the same; if it moved, the result is "Task not found" (what Java's participant filter already gives).

A creator's unchanged save still `$set`s `assignedTo` as an ObjectId (keeps PR #65 behaviour for string-stored ids) and refreshes `assignedToName` from the user record. If the record is missing, keep the stored name (do not write `undefined`) instead of unassigning.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| app/actions.ts | modify | `updateTask` rules; 422 mapping; `Task.isCreator` set by `getTasks` in both modes |
| app/crud/page.tsx | modify | read-only assignee for non-creator; current-assignee option for creator |
| backend/src/main/java/com/denotes/api/tasks/TaskService.java | modify | same rules |
| backend/src/main/java/com/denotes/api/tasks/TaskRepository.java | modify | add `updateAsAssignee` |
| backend/src/main/java/com/denotes/api/tasks/MongoTaskRepository.java | modify | implement it |
| app/__tests__/actions.task-assignee.test.ts | modify | new cases |
| app/__tests__/task-actions.java.test.ts | modify | 422 message mapping, `isCreator` |
| app/crud/__tests__/page.assignee.test.tsx | add | form behaviour |
| backend/src/test/java/com/denotes/api/tasks/TaskControllerTest.java | modify | new cases; fix one fixture (see tasks) |
| backend/src/test/java/com/denotes/api/tasks/MongoTaskRepositoryTest.java | modify | filter and update shape |
| FEATURE_FLAGS.md | modify | deploy-order note |

`lib/tasks/assignee.ts` (`normalizeAssigneeId`) is reused unchanged.

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `updateTask` | yes (session) | unchanged | adds error "Only the task creator can change the assignee" |
| `getTasks` | yes (session) | unchanged | each task adds `isCreator: boolean` (`createdBy === userId`) |
| `PUT /api/v1/tasks/{id}` | yes (service JWT) | unchanged | adds 422 `{"error":"Only the task creator can change the assignee"}` |

Next maps a 422 with exactly that message to the new error and any other 422 to the friends error. 403 is not usable: `lib/javaApi/client.ts` treats it as a misconfigured secret.

Java:
- `boolean updateAsAssignee(ObjectId userId, ObjectId id, String title, String description, boolean completed, Date deadline)`: filter `_id` and `assignedTo == userId`; sets title, description, completed, updatedAt; sets or unsets deadline; never touches assignment fields. Response has no `notify`.
- Creator check compares the stored `userId` / `createdBy` with the caller using `normalizeStoredId`.
- `resolveAssignee` must skip the friend check for an unchanged assignee and, when the user record is missing, keep the id and stored `assignedToName`. `repo.update` currently sets `assignedToName` whenever the id is non-null, so it must not set it when the name is null.

## UI
`app/crud/page.tsx` stays a client component. No session hook: the server supplies `isCreator`.
- Editing with `isCreator === false`: replace the select with the assignee name and "Only the task creator can change this." The form still submits the unchanged id.
- Editing as creator with `assignedTo` not among friends: add one option with that id, labelled with `assignedToName`.
- Create form: unchanged.

## Feature Flag / Env
None. This is a bug fix.

## Rollout
Merging to `main` deploys the Java service (`.github/workflows/deploy-java-api.yml`, `backend/**`) separately from Next. The request shape is unchanged, so either order is safe. With `JAVA_API_TASKS` on, assignee saves keep failing until Java is deployed; new Java with old Next shows the friends message for a rejected reassignment.
