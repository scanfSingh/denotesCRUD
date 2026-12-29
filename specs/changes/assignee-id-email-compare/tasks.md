# Tasks: assignee-id-email-compare

## Implementation Checklist
- [x] Add `normalizeAssigneeId` in `lib/tasks/assignee.ts` with unit tests
- [x] Use it in the Mongo path of `createTask` (input and self check)
- [x] Use it in the Mongo path of `updateTask` (input, self check, previous-assignee check)
- [x] Use it in `taskFormInput` for Java mode; update the `TaskInput.assignedTo` comment
- [x] Add `app/__tests__/actions.task-assignee.test.ts`
- [x] Extend `app/__tests__/task-actions.java.test.ts`
- [x] Normalise and compare by id in `TaskService`; update the `TaskRequest` javadoc
- [x] Extend `TaskControllerTest`
- [x] Run `npx tsc --noEmit`, `npm test`, `npm run build`, and `./gradlew test` in `backend/`

## Notes
- Do not change `lib/email.ts` or the arguments passed to `sendTaskAssignedEmail`.
- Do not change `canUpdate` or the repository filters.
- The existing Java-mode test mocks `ObjectId`; the new Mongo-mode test should use the real one.
