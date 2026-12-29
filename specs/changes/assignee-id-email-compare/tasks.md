# Tasks: assignee-id-email-compare

## Implementation Checklist
- [ ] Add `normalizeAssigneeId` in `lib/tasks/assignee.ts` with unit tests
- [ ] Use it in the Mongo path of `createTask` (input and self check)
- [ ] Use it in the Mongo path of `updateTask` (input, self check, previous-assignee check)
- [ ] Use it in `taskFormInput` for Java mode; update the `TaskInput.assignedTo` comment
- [ ] Add `app/__tests__/actions.task-assignee.test.ts`
- [ ] Extend `app/__tests__/task-actions.java.test.ts`
- [ ] Normalise and compare by id in `TaskService`; update the `TaskRequest` javadoc
- [ ] Extend `TaskControllerTest`
- [ ] Run `npx tsc --noEmit`, `npm test`, `npm run build`, and `./gradlew test` in `backend/`

## Notes
- Do not change `lib/email.ts` or the arguments passed to `sendTaskAssignedEmail`.
- Do not change `canUpdate` or the repository filters.
- The existing Java-mode test mocks `ObjectId`; the new Mongo-mode test should use the real one.
