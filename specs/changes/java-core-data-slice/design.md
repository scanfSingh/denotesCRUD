# Design: java-core-data-slice

## Approach
Same strangler pattern as notes: each of the 12 actions keeps its signature and Mongo code. When its area is on and the shared Java config is valid, the action calls a typed wrapper (`lib/javaApi/{subjects,tasks,topicLinks}Client.ts`) through `javaFetch` (with the new `slice` per area), then performs the side effects Next owns (`revalidatePath`, email). The existing Mongo code is the fallback/else path, untouched. Java exposes `/api/v1/subjects`, `/api/v1/tasks`, `/api/v1/topic-links`, scoped by token `sub`, using raw `Document` access (no `_class`, exact BSON types), repository interfaces whose every method takes the user id, and the existing `SecurityConfig`, `ApiException`/`ApiExceptionHandler`, `MongoConfig`, `RequestLogFilter`.

### Decisions
- **Three areas (D14).** `JAVA_AREAS` gains `subjects: "JAVA_API_SUBJECTS"`, `tasks: "JAVA_API_TASKS"`, `topicLinks: "JAVA_API_TOPIC_LINKS"` (camelCase key to UPPER_SNAKE env, like `dailyPractice`). Added in the same PR as the Java endpoints (roadmap rule 2). Add `isJavaSubjectsEnabled()`, `isJavaTasksEnabled()`, `isJavaTopicLinksEnabled()`. The truth table in `config.ts` is unchanged; the existing registry-driven tests extend automatically, but `config.test.ts` pins the exact registry object and must be updated.
- **Normalisation stays in Next** (JS `trim()` differs from Java): `title.trim()`, `description?.trim() || ""`, `color?.trim() || "#6366f1"`. Java stores what it receives, rejects a blank title (`isBlank`, defensive) and enforces size limits (1 MiB per text field, `"Task is too large"` / `"Subject is too large"`, 400).
- **Deadline**: Next computes `new Date(deadlineStr)` (only when `deadlineStr && deadlineStr.trim() !== ""`) and sends `deadlineMs = date.getTime()`, or `0` when `NaN` (what the BSON serializer stores for Invalid Date). Java stores `new Date(ms)`. Absent means no deadline.
- **Blank-title and self-link short circuits** run in Next before any request, so those messages never depend on Java. For `deleteSubject`, ids not matching `/^[0-9a-fA-F]{24}$/` take the Mongo path (nothing sent, so allowed) to reproduce quirk 10 byte-for-byte; Java also unsets-then-400s defensively.
- **Status codes (D16)**: 400 title/invalid id (`"Invalid id"`), 404 not found, 409 permission denied, 422 assignee not a friend; 401 empty body. Next maps status plus action to the existing message strings. 403 is never used (the client treats it as unavailable).
- **Failure policy** identical to notes. Reads fall back on `JavaApiUnavailable`/`JavaApiNotSent`; `getSubject` returns `null` on 400/404. Writes: `JavaApiNotSent` falls to Mongo; 404/409/422/400-title are mapped to the existing messages; anything else rethrows into the action's outer catch, which logs and returns the generic `Failed to ... ` message. No retries.
- **Friendship lookup (read-only, user-scoped)**: new Java `friends.FriendshipLookup.areAcceptedFriends(ObjectId caller, ObjectId other)` running exactly `friendRequests.find({$or:[{from:caller,to:other,status:"accepted"},{to:caller,from:other,status:"accepted"}]}).limit(1)`. It is an internal service method, not an endpoint; it takes the caller id from the token only, never from the body; returns a boolean, never the document. S2 extends the same package.
- **Existence probe (D15)**: update/delete/toggle run `findOne({_id, $or:[userId,createdBy,assignedTo = sub]})` (delete: `$or[userId, createdBy]`). Only on a miss, a projection-only `findOne({_id}, {_id:1})` distinguishes 404 from 409. The write filter is `_id` plus the same `$or`, so a task changed between check and write cannot be written by a non-owner.
- **Display names (D17)**: Java ports `maskEmail`, `maskEmailsInText`, `clampName`, `sanitizeStoredName`, `publicDisplayName` (`privacy` package, shared `JsWhitespace` moved to `common`) for writing `createdByName`/`assignedToName` and for read-time backfill. Next still applies `sanitizeStoredName(...)`/`|| "Unknown"` when mapping the JSON, exactly as today, so read parity depends on the port only for backfilled names. Vectors: `backend/src/test/resources/vectors/public-names.json`, generated once from the TS functions (script kept in the scratchpad, not committed), asserted by Jest and JUnit. Cases: email-shaped names, `a@b@c`, tokens with several `@`, NBSP/BOM/U+2028/U+3000 padding, 100-unit clamp with a surrogate pair at the cut, empty/null name with masked email, no name and no email (`"Unnamed user"`), public vs private domains, plus-tags, Unicode local parts (code-point `Array.from`).
- **Email data (D18)**: create/update responses carry `notify: {to, toName, fromName}` only when Mongo mode would send an email: assignee resolved, raw `assignedTo !== sub`, assignee has an email, and (update) the assignee differs from the pre-update `assignedTo`. `fromName` is the creator's `publicDisplayName` (`"Unknown"` if the user doc is missing) on create and the updater's (`"Someone"`) on update. Next calls `sendTaskAssignedEmail(notify.to, notify.toName, notify.fromName, title.trim(), description?.trim())` fire-and-forget with the same `.catch(logError)`. Java never logs `notify`.
- **Name backfill in `getTasks`**: Java may batch the `users` lookups (one `$in` query, deduped) instead of N+1; output must be identical.
- **Links**: two idempotent `updateOne`s in the same order as today, no transaction. Both topics are verified first by two scoped `findOne`s. Any topic id that is not 24-hex gives 400 before any write.
- **Indexes**: Java creates none; `ensureAppIndexes` still runs from Mongo `getTasks`.
- **Logging**: `RequestLogFilter` unchanged; services never log titles, descriptions, names or emails.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/javaApi/config.ts` | modify | three registry entries; `isJavaSubjectsEnabled`, `isJavaTasksEnabled`, `isJavaTopicLinksEnabled` |
| `lib/javaApi/subjectsClient.ts` | add | `javaCreateSubject/ListSubjects/GetSubject/UpdateSubject/DeleteSubject`, `toSubject` |
| `lib/javaApi/tasksClient.ts` | add | create/list/update/delete/toggle wrappers, `toTask`, `TaskInput`, `notify` type |
| `lib/javaApi/topicLinksClient.ts` | add | `javaLinkTopics`, `javaUnlinkTopics` |
| `lib/javaApi/__tests__/{config,subjectsClient,tasksClient,topicLinksClient}.test.ts` | modify/add | |
| `app/actions.ts` | modify | 12 actions branch on their area; helpers `subjectFormInput`, `taskFormInput`; Mongo code untouched |
| `app/__tests__/{subject,task,topic-link}-actions.java.test.ts` | add | routing, parity quirks, fallback policy, side effects |
| `lib/privacy/__tests__/publicNameVectors.test.ts` | add | TS side of the shared vectors |
| `backend/src/test/resources/vectors/public-names.json` | add | shared vectors |
| `backend/src/main/java/com/denotes/api/common/JsWhitespace.java` | move | from `dailypractice` (made public); daily-practice imports updated, tests unchanged |
| `backend/src/main/java/com/denotes/api/privacy/{MaskEmail,PublicNames}.java` | add | ports |
| `backend/src/main/java/com/denotes/api/friends/{FriendshipLookup,MongoFriendshipLookup}.java` | add | read-only lookup |
| `backend/src/main/java/com/denotes/api/subjects/{SubjectController,SubjectService,SubjectRepository,MongoSubjectRepository,SubjectDto,SubjectRequest}.java` | add | |
| `backend/src/main/java/com/denotes/api/tasks/{TaskController,TaskService,TaskRepository,MongoTaskRepository,UserNameLookup,TaskDto,TaskRequest,TaskWriteResponse}.java` | add | |
| `backend/src/main/java/com/denotes/api/topiclinks/{TopicLinkController,TopicLinkService,TopicLinkRepository,MongoTopicLinkRepository,TopicLinkRequest}.java` | add | |
| `backend/src/test/java/com/denotes/api/{subjects,tasks,topiclinks,friends,privacy}/*Test.java` | add | MockMvc (`ApiTestBase`, `TestTokens`), Mockito on `MongoCollection` |
| `backend/src/test/java/com/denotes/api/security/JwtSecurityTest.java` | modify | add the new routes to the 401 matrix |
| `backend/README.md`, `FEATURE_FLAGS.md`, `QUICK_START.md`, `.claude/skills/denotes-project/SKILL.md` | modify | env names, contracts, deploy order |
| `specs/changes/java-common-flag/roadmap.md` | modify | S1 rows `done (...)` (done in the spec stage) |

No change to `infra/`, `render.yaml`, `tsconfig.json`, `jest.config.ts`, `.vercelignore`, `app/crud`, `app/topics`.

## Data Model
None. Same collections (`subjects`, `tasks`, `topics`) and documents; `users` and `friendRequests` are read only. No migration, no indexes; both runtimes read/write concurrently.
- `subjects`: `{title, description, color, userId: ObjectId, createdAt, updatedAt}` (CV subjects add `source`, `cvKey`; never touched by Java updates).
- `tasks`: `{title, description, completed, userId: ObjectId, createdBy: ObjectId, createdByName, createdAt, updatedAt, assignedTo?: ObjectId, assignedToName?, deadline?: Date}`.
- `topics.linkedTopics`: array of ObjectId (existing).

## Server Actions / API
Java (bearer token on all; `userId = sub`):

| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `POST /api/v1/subjects` | Yes | `{title, description, color}` | 201 `{id}`; 400 `Title is required` |
| `GET /api/v1/subjects` | Yes | none | 200 `Subject[]` sorted by `title` asc by MongoDB: `{_id, title, description, color, source?, createdAt, updatedAt}` |
| `GET /api/v1/subjects/{id}` | Yes | id | 200 `Subject`; 400 `Invalid id`; 404 |
| `PUT /api/v1/subjects/{id}` | Yes | `{title, description, color}` | 204; 400; 404 `Subject not found` |
| `DELETE /api/v1/subjects/{id}` | Yes | id | unsets `subjectId` (raw string) on the user's topics, then deletes; 204; 404 `Subject not found`; 400 `Invalid id` (after the unset) |
| `POST /api/v1/tasks` | Yes | `{title, description, assignedTo?, deadlineMs?}` | 201 `{id, notify?}`; 400; 422 not a friend |
| `GET /api/v1/tasks` | Yes | none | 200 `Task[]` (`createdAt` desc): `{_id, title, description?, completed, assignedTo?, assignedToName?, createdBy, createdByName, deadline?, createdAt, updatedAt}` |
| `PUT /api/v1/tasks/{id}` | Yes | `{title, description, completed, assignedTo?, deadlineMs?}` | 200 `{notify?}`; 400; 404; 409 permission; 422 not a friend |
| `PUT /api/v1/tasks/{id}/completed` | Yes | `{completed}` (target value, already inverted by Next) | 204; 404; 409 |
| `DELETE /api/v1/tasks/{id}` | Yes | id | 204; 404; 409 |
| `POST /api/v1/topic-links` | Yes | `{topicId, linkedTopicId}` | 204; 400 `Invalid id`; 404 `Topic not found` |
| `DELETE /api/v1/topic-links/{topicId}/{linkedTopicId}` | Yes | ids | 204; 400 `Invalid id` |

Next server actions keep signatures, session auth via `getCurrentUserId()` and return shapes. Revalidation: tasks `"/crud"`; subjects and links `"/topics"`.

## UI
None. `app/crud/page.tsx`, topics pages and components untouched. All new Next code is server-only under `lib/javaApi/`.

## Feature Flag / Env
- New Next server-only env vars (names only): `JAVA_API_SUBJECTS`, `JAVA_API_TASKS`, `JAVA_API_TOPIC_LINKS`. Not `NEXT_PUBLIC_`, not in `lib/featureFlags.ts`; documented in FEATURE_FLAGS.md "Server-only backend switches", QUICK_START.md, `backend/README.md`, SKILL.md.
- Java: no new env vars. Reuses `JAVA_API_URL`, `JAVA_API_SECRET`, `JAVA_API_TIMEOUT_MS`.
- Rollout caveat: these entries are inherited by `JAVA_API_ENABLED=true`. With the master flag already on, merging this PR enables the three areas in Next, so the Java build with these endpoints must be deployed and `/actuator/health` verified first (Java first, Next second). If Next goes first, reads fall back but writes fail with the generic message (404 is not a fallback). Rollback: `JAVA_API_<AREA>=false`.
