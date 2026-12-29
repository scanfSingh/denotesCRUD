# Proposal: assignee-id-email-compare

## Problem Statement
`updateTask` decides whether to send the "you've been assigned" email by comparing the submitted assignee id, as a raw string, with the stored id's `toString()`. A submitted id that names the same user in another spelling (upper-case hex) is treated as a new assignee and the email is sent again. The "is this me?" check in `createTask` and `updateTask` has the same flaw. The Java tasks slice mirrors it on purpose (`Assignee.raw`).

## Goals
- Saving a task with an unchanged assignee never sends the assignment email, however the id is spelled.
- Assigning a task to yourself never emails you, however the id is spelled.
- Same behaviour in Mongo mode and Java mode.

## Non-Goals
- Changing email content, subjects or senders.
- Changing who may view, edit, toggle or delete a task (`canUpdate`, the repository `$or` filters).
- Data migration or repair.
- Duplicate emails from two saves in flight at the same time (both read the old assignee).
- An assignee who is not the creator being unable to save the task (see Background).
- New env vars or feature flags.

## Acceptance Criteria
- [ ] Updating a task and submitting the current assignee's id in upper-case or mixed-case hex sends no email.
- [ ] Updating a task and submitting the current assignee's id with leading or trailing whitespace saves successfully and sends no email.
- [ ] Updating a task whose `assignedTo` is stored as a string (any case), with the same assignee submitted, sends no email.
- [ ] Creating or updating a task with your own id as assignee, in any case or padding, sends no email to you.
- [ ] Assigning a task to a different friend (on create, on first assignment, or on reassignment) still sends exactly one email to that friend, with the same recipient, names, title and description as before, including when the id is submitted upper-case or padded.
- [ ] The stored `assignedTo` is a BSON ObjectId after create and update, as before.
- [ ] A blank or whitespace-only assignee still means unassigned, and a malformed id still fails with the same error as before.
- [ ] In Java mode, Next sends the normalised id (omitted when blank), and the Java service applies the same rules when called with an un-normalised id.
- [ ] No new env vars or flags; `lib/email.ts` is unchanged.

## Background
- Mongo path, `app/actions.ts` `updateTask`: `previousAssignee = task.assignedTo?.toString()`, then `assignedToId !== userId && assignedToId !== previousAssignee`, where `assignedToId` is the raw form value.
- Java path: `backend/src/main/java/com/denotes/api/tasks/TaskService.java` compares `assignee.raw()` with `userId` and with `task.get("assignedTo").toString()`. Next forwards the raw form string (`taskFormInput`).
- **Reachability (from reading the code and git history, not from a reported reproduction):** every version of this app has written `assignedTo` as an ObjectId, whose `toString()` is lower-case, and the form in `app/crud/page.tsx` submits lower-case ids from the server. So a normal save through the current UI does not resend. The bug needs a non-canonical id from a direct server action or API call, or stored data this app did not write. This change is defensive.
- A padded id does not currently resend: `new ObjectId(" <hex> ")` throws (Java: 400), so the save fails. Trimming makes such a save succeed.
- Separate problem, not fixed here: an assignee who did not create the task submits their own id on save, the friends-only check rejects it ("You can only assign tasks to your friends"), so they cannot save edits.
- Practice reminders (`lib/dailyPractice/reminders.ts`, `app/api/cron/practice-reminders/route.ts`) select users by their own practice data and never read tasks or assignee ids. The announcement email cron is the same. The notifications bell (`app/components/WhatsNew.tsx`) shows announcements only. None has this comparison, so all are out of scope.
