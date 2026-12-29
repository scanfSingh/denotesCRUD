# Tasks: assignee-edit-rights

## Implementation Checklist
- [x] `app/actions.ts`: add `isCreator?: boolean` to `Task` and set it in `getTasks` (Mongo and Java mappings)
- [x] `app/actions.ts`: apply the creator / unchanged-assignee rules in the Mongo path of `updateTask`
- [x] `app/actions.ts`: map the Java 422 creator-only message in `updateTask`
- [x] `TaskRepository` and `MongoTaskRepository`: add `updateAsAssignee`; do not set a null `assignedToName` in `update`
- [x] `TaskService.update`: apply the same rules
- [x] `app/crud/page.tsx`: read-only assignee for non-creators
- [x] `app/crud/page.tsx`: option for a current assignee who is not in the friends list
- [x] Jest tests per `test.md`
- [x] Java tests per `test.md`
- [x] `FEATURE_FLAGS.md`: note that Java mode needs the new Java build for assignee saves
- [x] Run `npx tsc --noEmit`, `npm test`, `npm run build`, `cd backend && ./gradlew test`

## Notes
- `TaskControllerTest.selfAssignmentInAnySpellingNeverNotifies` mocks an accessible task that the caller (`me`) neither created nor is assigned to. Under the new rule that returns 422. Make the fixture owned by `me`; keep its assertions.
- The update document for an assignee must not produce an empty `$unset` (Mongo rejects it).
- The assignee's Mongo filter is `{ _id, assignedTo: task.assignedTo }` (the value as stored).
- Lock the picker only when `isCreator === false`, not when it is undefined.
- `normalizeAssigneeId(task.assignedTo)` is already used for the email check; reuse that value.
- Keep the existing PR #65 tests passing unchanged.
