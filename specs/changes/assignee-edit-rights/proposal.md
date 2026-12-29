# Proposal: assignee-edit-rights

## Problem Statement
Someone who was assigned a task, and did not create it, cannot save any edit to it. The edit form submits `assignedTo` = their own id, the friends-only check looks for a friendship between them and themselves, finds none, and returns "You can only assign tasks to your friends". The same check stops a creator from saving a task whose assignee is no longer their friend. This is decision 2 of `specs/changes/assignee-id-email-compare/proposal.md`.

## Confirmed
Reproduced on 2026-12-29 at `b93b806` with temporary tests (removed afterwards, all passed against current code):

| Case | Current result |
| ---- | -------------- |
| Mongo `updateTask`, assignee saves with own id | friends error, no write |
| Java `PUT /api/v1/tasks/{id}`, assignee saves with own id | 422, no write |
| `/crud` edit form, opened by the assignee | select shows "Unassigned", submits own id |
| Mongo, assignee picks one of their own friends | succeeds: the task is handed to someone the creator did not choose |
| Mongo, assignee submits no assignee | succeeds: the task is unassigned and leaves their list |
| Mongo, creator saves a task assigned to an ex-friend | friends error, no write |

The last three rows were run on Mongo only; the Java code applies the same rules (`TaskService.resolveAssignee`).

## Goals
- An assignee can save title, description, deadline and completion on a task assigned to them.
- Only the creator can change who a task is assigned to.
- Saving an unchanged assignee never needs a friendship.
- The edit form shows the real assignee.
- Same behaviour in Mongo mode and Java mode.

## Non-Goals
- Changing who can view, toggle or delete a task.
- Changing assignment email content or when a creator's assignment sends one (PR #65 behaviour stays).
- The Delete button shown to assignees, which the server already rejects.
- Two saves in flight sending two emails; deadline time-zone handling; data repair.
- New env vars or feature flags.

## Acceptance Criteria
- [ ] 1. An assignee who did not create the task can change title, description, deadline and completion, and the save succeeds even with no self-friendship and even if they are no longer the creator's friend.
- [ ] 2. An assignee's save leaves the stored `assignedTo` and `assignedToName` untouched and sends no email.
- [ ] 3. An assignee who submits a different assignee, or none, gets "Only the task creator can change the assignee", and nothing is written or emailed.
- [ ] 4. A creator can save a task with an unchanged assignee who is no longer their friend (or whose user record is gone): the assignment is kept and no email is sent.
- [ ] 5. A creator assigning a new person still needs an accepted friendship, can still unassign, and emails are sent exactly as after PR #65.
- [ ] 6. A user who is neither creator nor assignee still gets "You don't have permission to update this task".
- [ ] 7. In the edit form, an assignee sees the assignee's name as read-only text, not a picker.
- [ ] 8. In the edit form, a creator whose current assignee is not in the friends list sees that assignee selected, not "Unassigned".
- [ ] 9. Java mode behaves as 1-6, and Next shows the same messages for the Java rejections.
- [ ] 10. No new env vars or flags; `lib/email.ts` is unchanged.

## Background
- What an assignee sees today (`app/crud/page.tsx`): the same card as the creator (toggle, Edit, Delete) and the same form with every field editable, including "Assign To" listing the assignee's own friends. Their own name is not an option.
- Server rules today: update and toggle are allowed to creator or assignee (`canUpdate` / `findAccessible(..., true)`); delete is creator only.
- Creator means `userId` or `createdBy` equals the caller.

## Decisions to check
1. **What may an assignee edit?**
   - A (recommended, specced): title, description, deadline, completion. The server already intends this; only the friend check blocks it.
   - B: completion only. Hide Edit for assignees and reject their updates. Toggle already works.
2. **May an assignee reassign?**
   - A (recommended, specced): no. Note this removes something that works today through the form (handing the task to one of their own friends).
   - B: yes, to their own friends, as today. The creator is not told and need not know that person.
3. **May an assignee remove themselves?**
   - A (recommended, specced): no. It cannot be undone by them, and today it takes picking a friend and then "Unassigned".
   - B: yes, as a "decline". Better as its own button.
4. **Creator keeping an ex-friend assigned.**
   - A (recommended, specced): allowed while unchanged. That person can already see the task.
   - B: unassign them when the friendship ends. A change to `removeFriend`, out of scope here.
5. **Delete button for assignees** (always fails today).
   - A (recommended): leave for a separate change.
   - B: hide it here; one condition using the new `isCreator` field.
