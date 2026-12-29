# Design: assignee-id-email-compare

## Approach
Normalise the assignee id once, where it enters, and use only the normalised value afterwards. A new helper `lib/tasks/assignee.ts`:

```ts
/** null/undefined -> "". Otherwise String(value).trim(), lower-cased only when it is 24 hex characters. */
export function normalizeAssigneeId(value: unknown): string
```

`String(value)` covers both stored forms (ObjectId and string). Anything that is not 24 hex keeps its value (trimmed), so `new ObjectId` still throws for it as today.

In the Mongo path of `createTask` and `updateTask`: `const assignedToId = normalizeAssigneeId(formData.get("assignedTo"))`; compare with `normalizeAssigneeId(userId)` and, in `updateTask`, with `normalizeAssigneeId(task.assignedTo)`. In `taskFormInput` (Java mode) send the normalised value and omit it when `""`.

In `TaskService`: `resolveAssignee` trims with `JsWhitespace.trim` (not `isBlank`, whose whitespace set differs from JS), treats empty as no assignee, and parses with `oid`. The self check becomes `!assignee.id().equals(caller)`. The previous-assignee check compares `assignee.id().toHexString()` with the stored value's `toString()`, trimmed and lower-cased when 24 hex. Drop the `raw` component of `Assignee`. Java normalises independently of Next, so deploy order does not matter.

## Stored form on write
No change. Both paths already store `new ObjectId(...)`, which is canonical regardless of input case, and the `tasks` queries (`assignedTo: new ObjectId(userId)`) depend on that type. Any legacy string value is replaced with an ObjectId the next time the task is saved with that assignee. No migration: the app has never written strings.

## Other paths checked
`updateTask` is the only reassign path. `toggleTask`, `setCompleted` and delete send no email and do not write `assignedTo`.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/tasks/assignee.ts | add | `normalizeAssigneeId` |
| lib/tasks/__tests__/assignee.test.ts | add | |
| app/actions.ts | modify | `taskFormInput`, `createTask`, `updateTask` |
| app/__tests__/actions.task-assignee.test.ts | add | Mongo mode |
| app/__tests__/task-actions.java.test.ts | modify | Normalised body; retitle the "raw form string" case |
| lib/javaApi/tasksClient.ts | modify | Comment on `TaskInput.assignedTo` only |
| backend/src/main/java/com/denotes/api/tasks/TaskService.java | modify | Normalise and compare |
| backend/src/main/java/com/denotes/api/tasks/TaskRequest.java | modify | Javadoc only ("raw form string") |
| backend/src/test/java/com/denotes/api/tasks/TaskControllerTest.java | modify | Parity cases |

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `createTask`, `updateTask` | yes (unchanged) | unchanged | unchanged |
| `POST /api/v1/tasks`, `PUT /api/v1/tasks/{id}` | yes (unchanged) | `assignedTo` may be padded or any case | unchanged |

## UI
None.

## Feature Flag / Env
None. This is a bug fix to existing behaviour.
