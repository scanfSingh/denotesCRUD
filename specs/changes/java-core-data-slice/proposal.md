# Proposal: java-core-data-slice

## Problem Statement
Roadmap slice S1 (`specs/changes/java-common-flag/roadmap.md`) moves the next 12 server actions to the Java service using the strangler pattern proven by `java-notes-slice` and `java-daily-practice-slice`: subjects (5), tasks (5) and topic links (2), with no user-visible change. Branch base: PR #52 (`java-common-flag`, commit a6f8284) is not yet in `origin/main`, so this branch is cut from `origin/feature/java-common-flag`.

## Scope
Exactly these actions in `app/actions.ts`:
- `subjects` area (`JAVA_API_SUBJECTS`): `createSubject`, `getSubjects`, `getSubject`, `updateSubject`, `deleteSubject`.
- `tasks` area (`JAVA_API_TASKS`): `createTask`, `getTasks`, `updateTask`, `deleteTask`, `toggleTask`.
- `topicLinks` area (`JAVA_API_TOPIC_LINKS`): `linkTopics`, `unlinkTopics`.

Three registry entries (owner decision D14), shipped in the same PR as their Java endpoints (roadmap rule 2), so each can be switched off alone.

## Goals
- Add the three areas to `JAVA_AREAS` and `/api/v1/subjects`, `/api/v1/tasks`, `/api/v1/topic-links` to `backend/`.
- Every Java query scoped by the token `sub`; reads fall back to Mongo, writes never fall back once a request may have been sent.
- Identical Mongo document shape, validation, ordering and error messages. `revalidatePath`, JS `trim()`, `new Date(deadline)` parsing, email sending and flag gating stay in Next.
- Java gets a read-only, user-scoped friendship lookup on `friendRequests` reproducing the current assignee check exactly.
- Mark the S1 rows in the roadmap done (already edited in this spec stage; see tasks).

## Non-Goals
- No UI, schema, index or data change. No fixes to the quirks listed below.
- No friends/sharing actions (S2), no email sending from Java (S4), no sanitization in Java.
- `lib/jobReady/cvTopicStore.ts` (writes `subjects`), admin counts of `tasks` (`getAdminStats`, `getAllUsersForAdmin`) and `ensureAppIndexes` stay in Next untouched.
- No Java feature-flag reads; no new Java env vars; no `infra/` or `render.yaml` change.

## Acceptance Criteria
- [ ] `JAVA_AREAS` contains exactly `topics, notes, dailyPractice, subjects, tasks, topicLinks`, with env names `JAVA_API_SUBJECTS`, `JAVA_API_TASKS`, `JAVA_API_TOPIC_LINKS`; the existing truth table holds for each (exact `"true"` on, unset/empty inherits `JAVA_API_ENABLED`, anything else off with one warning for unrecognised values); the areas are independent of each other and of topics/notes/dailyPractice.
- [ ] With an area off, every action in it behaves exactly as before and never calls `fetch`; with it on but `JAVA_API_URL`/`JAVA_API_SECRET` invalid, it uses Mongo and logs one warning.
- [ ] With an area on, each of the 12 actions sends `Authorization: Bearer <HS256 token>` with `sub` = session user id and returns the same shapes as today (`{success, id}`, `Subject[]`, `Subject | null`, `Task[]`, `{success}` / `{success:false, error}`), `Date` fields as `Date`, absent optionals omitted.
- [ ] Unauthenticated callers get `Unauthorized` / `[]` / `null` from Next before any Java call; Java answers 401 (empty body) for a missing/invalid/expired token or non-24-hex `sub`.
- [ ] Subjects: create stores `{title, description, color, userId: ObjectId, createdAt, updatedAt}` with values already normalised by Next (`title.trim()`, `description?.trim() || ""`, `color?.trim() || "#6366f1"`); update `$set`s `title, description, color, updatedAt` filtered by `_id` + `userId` only; list is sorted by `title` ascending by MongoDB (no collation, no Java sort); read mapping gives `description || ""`, `color || "#6366f1"`, `source: "cv"` only when stored `source === "cv"`.
- [ ] `deleteSubject` order is preserved: first unset `subjectId` (matched as the raw string) on the user's topics, then delete the subject; a missing subject still unsets topics and returns `Subject not found`; no topic is deleted and no reindex is scheduled.
- [ ] Tasks: create stores `{title, description, completed:false, userId, createdBy, createdByName, createdAt, updatedAt}` plus `assignedTo`/`assignedToName` only when assigned and `deadline` only when provided; the task list is every task where `userId`, `createdBy` or `assignedTo` equals the caller, sorted `createdAt` descending, with the same name backfill and `sanitizeStoredName`/`"Unknown"` rules.
- [ ] Task permission rules and message text are unchanged: update and toggle allowed for `userId`/`createdBy`/`assignedTo`, delete for `userId`/`createdBy` only; `Task not found`, `You don't have permission to update this task`, `... delete this task`, `... toggle this task`, `You can only assign tasks to your friends`, `Title is required`.
- [ ] Assignee check: Java accepts an assignee only if an `accepted` `friendRequests` document exists in either direction between the caller and the assignee (same `$or` as today), via a read-only lookup that always includes the caller's id in the filter and never returns the document.
- [ ] Task update `$unset`s `assignedTo`, `assignedToName` when no assignee is supplied and `deadline` when none is supplied, and `$set`s `completed` from the form (`"true"` only); toggle sets `completed` to the value Next computed (`!completed`) plus `updatedAt`.
- [ ] Assignment email behaviour is unchanged: still sent from Next via `sendTaskAssignedEmail`, fire-and-forget, only when the assignee has an email, is not the caller, and (update) differs from the previous assignee; Java returns the data needed and never the data for any other case.
- [ ] Topic links: `linkTopics` rejects `topicId === linkedTopicId` in Next before any call (`A topic cannot be linked to itself`), requires both topics owned by the caller (`Topic not found`) and then `$addToSet`s each id into the other's `linkedTopics`, scoped by `_id` + `userId`; `unlinkTopics` `$pull`s both directions, always succeeds for valid ids even if topics are missing or foreign (nothing is modified for foreign ones).
- [ ] Reads (`getSubjects`, `getSubject`, `getTasks`): on timeout, network error, 5xx, 401/403 or `JavaApiNotSent`, log and fall back to the Mongo code; `getSubject` returns `null` on Java 400/404.
- [ ] Writes: once a request may have been sent (timeout, network error, 5xx, 401/403) there is no Mongo fallback and no retry; the existing generic message (`Failed to create task`, `Failed to unlink topics`, ...) is returned and logged. Fallback to Mongo only when nothing was sent.
- [ ] After a confirmed successful Java write Next calls `revalidatePath("/crud")` (tasks) or `revalidatePath("/topics")` (subjects, links) exactly as today; never on failure; Java never calls it. No action in this slice calls `scheduleUserContentReindex` today and none starts to.
- [ ] Java-side display names (`createdByName`, `assignedToName`, backfill) are byte-identical to `publicDisplayName`/`sanitizeStoredName` for every vector in a shared JSON file asserted by both a Jest and a JUnit test.
- [ ] Parity quirks listed in Background are each pinned by a test (Jest for the Next side, JUnit for Java).
- [ ] `lib/javaApi/*` stays server-only; `app/crud`, `app/topics` and `app/components` are untouched.
- [ ] Logs from the new endpoints contain no task/subject text, user names or emails, token, secret or URI (a test asserts a task body is not logged).
- [ ] FEATURE_FLAGS.md, QUICK_START.md, `backend/README.md` and SKILL.md document the three env var names; the registry-driven docs test and `app/__tests__/java-roadmap.test.ts` stay green; S1 rows in `roadmap.md` read `done (JAVA_API_*)`.
- [ ] `./gradlew test` (backend), `npm test`, `npx tsc --noEmit` and `npm run build` pass.

## Background (current behaviour, parity quirks to preserve)
Source: `app/actions.ts` (tasks ~380-775, links ~1135-1217, subjects ~1219-1418).
1. **Date parsing**: `deadline = new Date(deadlineStr)` for any non-blank string. An unparsable string gives an Invalid Date which the BSON serializer stores as epoch 0 (1970-01-01T00:00:00Z); verified with the installed `bson` 6.10.4. JS date parsing cannot be reproduced in Java, so Next parses and sends epoch milliseconds (0 for Invalid Date). `getTasks` returns `deadline` as stored.
2. **`updateTask` resets state from the form**: `completed` is `formData.get("completed") === "true"`, so an absent field sets `completed=false`; absent assignee clears assignment, absent deadline clears the deadline.
3. **Silent unassign**: if the friendship exists but the assignee's `users` document is missing, the task is saved with no assignee (create) or the assignment is cleared (update), with no error.
4. **Update/delete/toggle read first without owner scoping**: `findOne({_id})` then a permission check, then write by `_id` only. Distinct messages for missing vs foreign task (`Task not found` vs permission) mean a caller can learn that a 24-hex task id exists. Invalid ids throw and give the generic `Failed to ... task`.
5. **`toggleTask(taskId, completed)`** sets `completed = !completed`: the argument is the current state.
6. **Task visibility is wider than ownership**: assignees see and edit tasks they did not create, but cannot delete them. Legacy tasks may lack `createdBy` (`createdBy` falls back to `userId` on read) or `createdByName` (backfilled from `users`, `"Unknown"` if missing; `assignedToName` backfilled or `undefined`).
7. **Names**: stored names come from `publicDisplayName(user)` (name sanitised and email-masked, else masked email, else `"Unnamed user"`); reads re-apply `sanitizeStoredName`. Uses JS `trim`/`\s`, a 100 UTF-16-unit clamp and `Array.from` code-point logic in `maskEmail`. The update-email path uses `"Someone"` as the updater name fallback, create uses `"Unknown"`.
8. **`getTasks` description** is returned as stored (no `|| ""` default), unlike subjects.
9. **Sort ties**: `getTasks` sorts by `createdAt` desc only and `getSubjects` by `title` asc only; tie order is whatever MongoDB returns. Java must use the same server-side sort spec and add no tiebreak. `title` sort is binary (uppercase before lowercase, no collation).
10. **`deleteSubject` is not transactional and not scoped to the subject**: it unsets `subjectId` on the user's topics (matching the raw string, topics store `subjectId` as a string) before checking the subject exists or the id is valid. A bad or foreign id still unsets topics (when a topic carries that exact string) and returns `Subject not found` (or the generic failure for an invalid ObjectId). Topics are not deleted.
11. **`linkTopics`**: the self-link check compares raw strings and runs before id validation; the two `$addToSet` writes are separate and idempotent (not atomic). `unlinkTopics` has no existence check and returns `{success:true}` for any pair of valid ids.
12. **Invalid ids**: `new ObjectId(s)` accepts only 24 hex characters (either case) in `bson` 6; anything else (including padded or 12-char strings) throws and surfaces as the generic failure message. Java `ObjectId.isValid` matches.
13. **No sanitization today**: task and subject text is trimmed but never HTML-sanitised; nothing is ported (same as notes).
14. `createTask` validates the title before the friendship check; the creator lookup happens before the friendship lookup (no observable effect). A caller assigning to themselves fails the friendship check unless a self-friendship document exists.
15. `getTasks` and `getSubjects`/`getSubject` read `ensureAppIndexes` only in the Mongo path of `getTasks`.

## Decisions for the owner (defaults used by this spec)
- **D15 (existence probe)**: preserving the distinct `Task not found` vs permission messages (quirk 4) requires one `_id`-only existence check outside the `userId` scope. Default: preserve parity; Java first runs the scoped query (`_id` and `$or[userId, createdBy, assignedTo]`), and only on a miss runs a projection-only existence check (`_id` only, returns no data). The write itself is then scoped, closing the read/write race. Alternative: collapse both cases to `Task not found` (strictly userId-scoped, but a visible message change for tampered ids).
- **D16 (status codes)**: the shared client treats 401/403 as "Java unavailable". Permission denial therefore cannot use 403. Default: Java returns 409 for permission denied and 422 for "assignee is not a friend", both with `{error}`; Next maps by status and action to the exact existing message text rather than relying on Java's text.
- **D17 (display-name port)**: Java needs `publicDisplayName`/`sanitizeStoredName`/`maskEmail` to write `createdByName`/`assignedToName` and backfill on read. Default: port into a shared `com.denotes.api.privacy` package with shared vectors, reused by S2. `JsWhitespace` moves from `dailypractice` to `common`.
- **D18 (email data)**: Java returns the assignee's email and display name and the actor name in the write response only when a notification is due, and Next sends the email (S4 gives Java a mailer). Default accepted by the existing split used for AI scoring.

## Additional quirk
16. **Self-link guard is a raw string compare**: `linkTopics("abc...", "ABC...")` (same ObjectId, different hex case) passes the guard and `$addToSet`s the topic's own id into its own `linkedTopics`. Java must not "fix" this: Next does the string compare, Java compares nothing.
