# Design: java-notes-slice

## Approach
Same strangler pattern as topics. Each of the five note actions keeps its signature; when `JAVA_API_NOTES` is on and the shared Java config is valid, the action calls `lib/javaApi/notesClient.ts`, which uses the existing `javaFetch` (60 s HS256 token, timeout, error classes). Java exposes `/api/v1/notes`, verifies the token, scopes every filter by `userId = sub` and reads/writes the existing `notes` collection through raw `Document` access (no `_class`, exact BSON types). Next then performs the side effects it owns today (`revalidatePath("/audio-notes")`, `scheduleUserContentReindex`). Mongo code stays in each action as the else/fallback path, untouched.

Why this slice is smaller than topics: one collection, five actions, no cascade on delete, no tombstone, no sanitization, no self-reference rule. `deleteNote` needs no response body (204).

### Decisions
- **Separate switch.** New env var `JAVA_API_NOTES` (`"true"` enables), independent of `JAVA_API_TOPICS`, so each slice can be enabled and rolled back alone. `JAVA_API_URL`, `JAVA_API_SECRET`, `JAVA_API_TIMEOUT_MS` are shared. Server-only, never `NEXT_PUBLIC_`; same documented deviation from skill convention 2.
- **Shared plumbing, no duplication.** `lib/javaApi/config.ts` becomes `getJavaApiConfig(slice: "topics" | "notes" = "topics")` with a small map slice -> env var name; `isJavaTopicsEnabled()` keeps working and `isJavaNotesEnabled()` is added; the "invalid config" warning is logged once per slice. `javaFetch` gets an optional `slice` (default `"topics"`) so existing topic callers and tests do not change. Java side: `oid()` (24-hex check -> 400 "Invalid id") and `iso(Date)` move from private statics in `TopicService`/`TopicDto` to a shared `com.denotes.api.common` class used by both; topic behaviour and tests are unchanged.
- **Trimming and normalisation stay in Next (parity).** JavaScript `String.trim()` removes more characters (e.g. NBSP U+00A0, BOM U+FEFF) than Java `String.trim()`/`strip()`, so doing it in Java would change stored data. Next sends already-normalised values: `title.trim()`, `(content ?? "").trim()`, `summary`, `transcription` likewise, `topicId` trimmed-or-omitted on create, trimmed-or-null on update. Java does not re-trim; it only rejects a blank title (`isBlank`, defensive) and enforces size limits (1 MiB per text field, "Note is too large" 400), then stores exactly what it received. (Pre-existing finding for the owner: topics' Java path trims title/description in Java, so a title consisting only of NBSP-style characters, or edge NBSP, could differ from Mongo mode. Not changed here; worth a follow-up.)
- **Update semantics.** Request fields: `title`, `content`, `summary`, `topicId`. Java `$set`s `title, content, summary, topicId, updatedAt`; `topicId` is the string when non-blank else `null` (absent or blank both clear it, matching `updateData.topicId = null`). `transcription` is not in the update contract; Java ignores it if sent (Jackson `FAIL_ON_UNKNOWN_PROPERTIES` stays Spring's default off).
- **Create.** Request `{title, content, summary, transcription, topicId?}`; Java inserts `{title, content, summary, transcription, userId, createdAt, updatedAt}` + `topicId` only when non-null/non-blank, `createdAt == updatedAt` (same `new Date()`, like Mongo path calling `new Date()` twice within ms; observably equal-or-1ms-apart, not asserted).
- **Failure policy.** Identical to topics. Reads fall back on `JavaApiUnavailable` (timeout, network, 5xx, 401/403, invalid JSON) and on `JavaApiNotSent`. `getNote` returns `null` on 400/404. Writes: `JavaApiNotSent` -> Mongo (nothing sent); `JavaApiHttpError` 404 -> `Note not found`; 400 "Title is required" -> `Title is required`; anything else rethrown into the existing outer `catch`, which returns `Failed to create|update|delete note` and logs. No retries.
- **Blank-title short circuit.** In Java mode Next checks the title before sending (as the topics branch does) so the user-visible error does not depend on Java.
- **Side effects stay in Next**, called only after a confirmed 2xx, same as Mongo path ordering (`revalidatePath` then `scheduleUserContentReindex`).
- **No sanitization** is added or ported: the Mongo path does not sanitize notes. Java stores as-is. If a sanitization requirement is introduced later it must be added to Next and Java together.
- **Indexes.** Java creates none. `ensureAppIndexes` (index on `notes.userId`) still runs from the Mongo `getNotes` path and from other actions; same caveat as topics.
- **Logging.** `RequestLogFilter` already logs method/route/status/duration/user/jti only; notes add nothing. Service code must not log note fields. A test asserts it.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/javaApi/config.ts` | modify | `getJavaApiConfig(slice)`, `isJavaNotesEnabled()`, per-slice warn-once; default slice `topics` keeps current behaviour |
| `lib/javaApi/client.ts` | modify | optional `slice` in `JavaFetchOptions` (default `"topics"`) passed to `getJavaApiConfig` |
| `lib/javaApi/notesClient.ts` | add | `javaCreateNote`, `javaListNotes`, `javaGetNote`, `javaUpdateNote`, `javaDeleteNote`, `toNote` |
| `lib/javaApi/__tests__/config.test.ts` | modify | add notes-switch cases, independence from topics |
| `lib/javaApi/__tests__/client.test.ts` | modify | slice option uses the right switch |
| `lib/javaApi/__tests__/notesClient.test.ts` | add | wrappers and mapping |
| `app/actions.ts` | modify | Five note actions branch on `isJavaNotesEnabled()`; add imports; helper `noteFormInput`; Mongo code untouched |
| `app/__tests__/note-actions.java.test.ts` | add | routing, parity, fallback policy, side effects |
| `types/` | none | `Note` interface already exported from `app/actions.ts` |
| `backend/src/main/java/com/denotes/api/common/` (new `ObjectIds`, `Dates` or one `Ids`/`Json` helper) | add | shared `oid()` and `iso()` |
| `backend/src/main/java/com/denotes/api/topics/TopicService.java`, `TopicDto.java` | modify | use shared helpers; no behaviour change |
| `backend/src/main/java/com/denotes/api/notes/{NoteController,NoteService,NoteRepository,MongoNoteRepository,NoteDto,NoteRequest}.java` | add | notes endpoints and logic, mirrors the topics package |
| `backend/src/test/java/com/denotes/api/notes/{NoteControllerTest,MongoNoteRepositoryTest}.java` | add | MockMvc (`ApiTestBase`, `TestTokens`) and Mockito on `MongoCollection` |
| `backend/src/test/java/com/denotes/api/security/JwtSecurityTest.java` | modify | add notes route to the "no/invalid token gives 401" matrix (if it enumerates routes) |
| `backend/README.md` | modify | notes API contract |
| `FEATURE_FLAGS.md` | modify | add `JAVA_API_NOTES` row and note on reads/writes |
| `QUICK_START.md` | modify | optional env var name |
| `.claude/skills/denotes-project/SKILL.md` | modify | layout + env var names |
| `specs/changes/java-notes-slice/*` | add | this spec |

No change to `infra/` (same container, same secrets, no new Java env var), `tsconfig.json`, `jest.config.ts` or `.vercelignore`.

## Data Model
None. Same Atlas database and `notes` collection, no migration, no new indexes, both runtimes read/write the same documents concurrently.

Created document: `{title: string, content: string, summary: string, transcription: string, userId: ObjectId, createdAt: Date, updatedAt: Date, topicId?: string}`.

## Server Actions / API
Java API (bearer token required on all; `userId = sub`; all filters include `userId: ObjectId(sub)`):

| Route | Auth required | Input | Output |
| ----- | ------------- | ----- | ------ |
| `POST /api/v1/notes` | Yes | `{title, content?, summary?, transcription?, topicId?}` (already trimmed by Next) | 201 `{id}`; 400 `{error:"Title is required"}` / `"Note is too large"` / `"Invalid id"` n/a |
| `GET /api/v1/notes` | Yes | none | 200 `Note[]` sorted `createdAt` desc: `{_id, title, content, summary, transcription, topicId?, createdAt, updatedAt}` (ISO dates, `content/summary/transcription` default `""`, `topicId` omitted when null) |
| `GET /api/v1/notes/{id}` | Yes | path id | 200 `Note`; 400 invalid id; 404 `{error:"Note not found"}` |
| `PUT /api/v1/notes/{id}` | Yes | `{title, content?, summary?, topicId?}` (blank/absent topicId clears) | 204; 400; 404 `{error:"Note not found"}` |
| `DELETE /api/v1/notes/{id}` | Yes | path id | 204; 400; 404 `{error:"Note not found"}` |

Invalid/missing token: 401, empty body (existing behaviour).

Next.js server actions (signatures, auth via `getCurrentUserId()` unchanged):

| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `createNote(formData)` | Yes (session) | unchanged | unchanged `{success, id}` / `{success:false,error}` |
| `getNotes()` | Yes | none | unchanged `Note[]` (Date fields) |
| `getNote(noteId)` | Yes | unchanged | unchanged `Note \| null` |
| `updateNote(noteId, formData)` | Yes | unchanged | unchanged |
| `deleteNote(noteId)` | Yes | unchanged | unchanged |

## UI
None. `app/audio-notes/page.tsx` and all components untouched. All new Next code is server-only (`lib/javaApi/*`, imports `node:crypto`).

## Feature Flag / Env
- New, Next.js server-only (Vercel): `JAVA_API_NOTES` (off by default; `"true"` enables). Reuses `JAVA_API_URL`, `JAVA_API_SECRET`, `JAVA_API_TIMEOUT_MS`. Not `NEXT_PUBLIC_`, not in `lib/featureFlags.ts`; documented in FEATURE_FLAGS.md ("Server-only backend switches"), QUICK_START.md and SKILL.md (names only).
- Java service: no new env vars.
- Rollout order: deploy the Java build containing `/api/v1/notes` first, then set `JAVA_API_NOTES=true` and redeploy Next. Rollback: unset and redeploy. If Next is switched on before Java is updated, Java returns 404 for `/api/v1/notes`: reads fall back to Mongo, but writes would fail with the generic error (404 is mapped to "Note not found" for update/delete and "Failed to create note" for create) because definite 4xx are not fallback cases. Called out in docs; deploy order matters.
