# Test Plan: assignee-id-email-compare

Email (`@/lib/email`), Mongo, auth and `next/cache` are mocked in Jest; Java tests mock the repository, user lookup and friendship lookup. Use ids containing hex letters so upper-casing changes them.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Unchanged assignee, other case | `updateTask` succeeds, no send; Java: no `notify` | app/__tests__/actions.task-assignee.test.ts; TaskControllerTest.java | mongodb, auth, email |
| 2 | Unchanged assignee, padded (include NBSP) | succeeds, no send / no `notify` | same two | same |
| 3 | Stored as string | stored upper and lower-case string vs same id: no send; caller is the creator | same two | same |
| 4 | Self in any spelling | create and update with own upper/padded id and a mocked self friendship: no send | same two | same |
| 5 | New assignee still emailed | create, first assign, reassign A to B (upper/padded B): one send with the exact existing arguments | same two | same |
| 6 | ObjectId stored | `insertOne` / `$set` value is an ObjectId; Java `repo.update` receives the ObjectId | same two | same |
| 7 | Blank and malformed | whitespace-only unassigns; `"nope"` gives "Failed to create/update task" (Java: 400) | same two | same |
| 8 | Java-mode parity | request body carries lower-case trimmed id, omits it when blank | app/__tests__/task-actions.java.test.ts | fetch, auth, email |
| 9 | No env/flag/email change | checked by diff review | - | - |

Also `lib/tasks/__tests__/assignee.test.ts`: null, undefined, ObjectId, padded upper hex, non-hex string (trimmed, case kept).

## Notes
- Criterion 9 is verified by reading the diff, not by a unit test.
- No test runs against a real MongoDB or sends real email.
