# Proposal: java-notes-slice

## Problem Statement
The Java backend migration (specs/changes/java-backend-foundation, PR #48) moved the five topic actions behind `JAVA_API_TOPICS`. The owner asked to move "notes" next. This change moves the core note CRUD (`createNote`, `getNotes`, `getNote`, `updateNote`, `deleteNote`) to the Java service using the same pattern and guarantees, with no user-visible change.

## What "notes" means here (scoping decision)
- There is exactly one note entity: the `notes` MongoDB collection, shown in the UI at `/audio-notes`. "Audio notes" are not a separate collection: a voice note is a normal `notes` document whose `transcription` field is filled; the record is created through `createNote` like any typed note.
- Document shape (as written by Next today): `{title, content, summary, transcription, topicId?, userId: ObjectId, createdAt, updatedAt}`. `topicId` is a plain string referencing a topic (not an ObjectId, not validated), set to `null` on update when cleared.
- There are no shared notes, no note comments, no other note-like collection. (Topic "sharing" is on topics, not notes. CV-generated study content is stored as topics, not notes.)

**In scope (moves to Java behind the switch):** the five note actions in `app/actions.ts` (lines ~1736-1951 on main).

**Left out, on purpose:**
- `/api/audio/transcribe`, `/api/audio/process`, `/api/audio/test` and `lib/audio/*` (OpenAI transcription and AI processing). The note is saved afterwards by the client calling `createNote`, so the AI part is cleanly separate and stays in Next.
- `lib/rag/notesLoader.ts` (reads `notes` directly for RAG reindexing) and `scheduleUserContentReindex`: stay in Next, unchanged.
- Admin counts of notes (`app/actions.ts` ~2403 and ~2495, `notesCollection.countDocuments`/aggregate) and `ensureAppIndexes` (`lib/db/indexes.ts` index `notes.userId`): stay in Next.
- Any new HTML sanitization (see Background: Next does not sanitize notes today, so none is ported).
- Account deletion/cascade (none exists for notes today), cron jobs, infra changes (same service, no new env var on the Java side).

## Goals
- Add a server-only switch `JAVA_API_NOTES`, off by default, reusing `JAVA_API_URL`, `JAVA_API_SECRET`, `JAVA_API_TIMEOUT_MS` and the same HS256 service token.
- Add a `/api/v1/notes` API to `backend/`, every query scoped by `userId` (token `sub`), operating on the existing `notes` collection with identical document shape and behaviour.
- Route the five note actions through it when the switch is on: reads fall back to Mongo on failure, writes never fall back once a request may have been sent.
- Keep `revalidatePath("/audio-notes")` and `scheduleUserContentReindex` in Next.
- Generalise the shared Java plumbing (config, client, repeated ObjectId/date helpers) instead of copying it.

## Non-Goals
- No UI, route, schema, index or data change; no migration.
- No AI, transcription, RAG or Gemini/OpenAI/Groq work.
- No behaviour fixes (quirks below are preserved).
- No new Java-side env vars, no infra change, no deployment.

## Acceptance Criteria
- [ ] `JAVA_API_NOTES` is read at call time by `lib/javaApi/config.ts`; unset or any value other than `"true"` means off, and then `createNote`, `getNotes`, `getNote`, `updateNote`, `deleteNote` behave exactly as before and never call `fetch`.
- [ ] With `JAVA_API_NOTES=true` but invalid `JAVA_API_URL`/`JAVA_API_SECRET`, notes use Mongo and one warning is logged; the topics switch is independent (turning one on does not turn the other on).
- [ ] `JAVA_API_NOTES` is not prefixed `NEXT_PUBLIC_`, is not in `lib/featureFlags.ts`, and is documented (name only) in FEATURE_FLAGS.md "Server-only backend switches", QUICK_START.md and the denotes-project SKILL.md.
- [ ] With the switch on, the five note actions send `Authorization: Bearer <HS256 token>` with `sub` = session user id to `/api/v1/notes` and return the same shapes as today (`{success, id}`, `Note[]`, `Note | null`, `{success}` / `{success:false,error}`), with `createdAt`/`updatedAt` as `Date` and absent optional fields omitted.
- [ ] Java: every repository method takes the user id and every Mongo filter includes `userId: ObjectId(sub)`; a user cannot read, update or delete another user's note (404 / not found).
- [ ] Java create stores `{title, content, summary, transcription, userId, createdAt, updatedAt}` plus `topicId` only when non-blank, with `title/content/summary/transcription` trimmed (done in Next, see design) and no `_class` field; `userId` is an ObjectId and dates are BSON dates.
- [ ] Java update `$set`s `title, content, summary, updatedAt` and `topicId` (the trimmed string, or `null` when blank or absent) and never touches `transcription`, `userId` or `createdAt`; missing or foreign note gives 404 `{error:"Note not found"}`.
- [ ] Java list returns the user's notes sorted by `createdAt` descending; get returns one note; delete removes only a note owned by the caller.
- [ ] Blank title: Next returns `{success:false, error:"Title is required"}` for create and update (in both Java and Mongo mode); Java also rejects it with 400 `{error:"Title is required"}`.
- [ ] Reads (`getNotes`, `getNote`): on timeout, network error, 5xx or 401/403, log and fall back to the Mongo code; `getNote` returns `null` on Java 400/404 like Mongo does for bad/missing ids.
- [ ] Writes (`createNote`, `updateNote`, `deleteNote`): once the request may have been sent (timeout, network error, 5xx, 401/403) there is no Mongo fallback and no retry; the generic error (`Failed to create note`, `Failed to update note`, `Failed to delete note`) is returned and logged. Fallback to Mongo happens only when nothing was sent (switch off, invalid config, token signing failure).
- [ ] Definite 404 maps to `Note not found` for update/delete; 400 invalid id maps to the generic failure message (same as today's thrown `ObjectId` error).
- [ ] After a successful Java write, Next still calls `revalidatePath("/audio-notes")` and `scheduleUserContentReindex(userId)`; neither is called on failure and Java never calls them.
- [ ] `deleteNote` in Java mode does not require any extra response data; no tombstone or other side effect exists for notes.
- [ ] Unauthenticated callers still get `Unauthorized` / `[]` / `null` from Next before any Java call; Java returns 401 with no detail for a missing/invalid/expired token or a non-24-hex `sub`.
- [ ] The shared Java plumbing is reused: notes use the existing `SecurityConfig`, `ApiException`/`ApiExceptionHandler`, `MongoConfig`, `RequestLogFilter`; the duplicated `oid()` and ISO-date helpers are extracted to a shared class used by both topics and notes; `lib/javaApi/client.ts` and `config.ts` are parameterised by slice rather than copied. Existing topic tests still pass unchanged.
- [ ] `lib/javaApi/*` stays server-only (no client component imports it); `/audio-notes` page and `app/components` are untouched.
- [ ] JUnit + MockMvc tests cover the notes controller, service rules and repository filters; Jest tests cover config, client slice handling, notesClient and the five actions' routing/fallback/side-effect behaviour. `./gradlew test`, `npm test`, `npx tsc --noEmit` and `npm run build` pass.
- [ ] Logs from the new endpoints contain no note title/content/summary/transcription, token, secret or URI (request log filter unchanged; a test asserts a note body is not logged).

## Background
- Actions live in `app/actions.ts` under "NOTES CRUD OPERATIONS". Only `app/audio-notes/page.tsx` calls them (`createNote`, `getNotes`, `updateNote`, `deleteNote`); `getNote` has no UI caller but is exported and kept.
- Observed behaviour that must be preserved (parity quirks):
  1. `createNote`: trims title; `content`, `summary`, `transcription` default to `""` and are trimmed; `topicId` stored only if non-blank (trimmed).
  2. `updateNote` does not accept or change `transcription`. For `topicId` a blank **or absent** value stores `null` (clears the link). This differs from topics, where absent means unchanged. Java and the Next client must follow the notes semantics.
  3. `getNotes`/`getNote` map missing `content/summary/transcription` to `""`, and `topicId?.toString()` so a stored `null` becomes `undefined` (omitted). `title` is returned as stored. `getNotes` also calls `ensureAppIndexes(db)` (Mongo path only).
  4. Invalid ObjectId strings throw today: `getNote` returns `null`, update/delete return the generic failure. Java returns 400 and the client maps it identically.
  5. Note content is NOT sanitized in Next today (unlike topic descriptions): no `sanitizeHtml` call in any note action. The page renders note text as plain text (`app/audio-notes/__tests__/page.text-rendering.test.tsx` asserts markup is not executed). Java stores as-is and there is nothing to port; flagged for the owner as a pre-existing observation, not changed here.
  6. `title` is validated after `client.connect()` in Mongo mode; irrelevant to observable behaviour.
