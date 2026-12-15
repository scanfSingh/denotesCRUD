# Tasks: java-notes-slice

## Implementation Checklist
- [x] 1. `lib/javaApi/config.ts`: add slice-aware `getJavaApiConfig(slice = "topics")`, `isJavaNotesEnabled()`, per-slice warn-once; keep `isJavaTopicsEnabled()` behaviour identical.
- [x] 2. `lib/javaApi/client.ts`: add optional `slice` to `JavaFetchOptions` (default `"topics"`) and pass it to `getJavaApiConfig`.
- [x] 3. `lib/javaApi/notesClient.ts`: `toNote`, `javaCreateNote`, `javaListNotes`, `javaGetNote` (null on 400/404), `javaUpdateNote`, `javaDeleteNote`, all with `slice: "notes"`.
- [x] 4. Java: extract shared `oid()` and ISO-date helper into `com.denotes.api.common`; switch `TopicService` and `TopicDto` to use them; run existing topic tests unchanged.
- [x] 5. Java: `NoteRequest` and `NoteDto` records (`topicId` omitted when null, ISO dates, `""` defaults).
- [x] 6. Java: `NoteRepository` interface (every method takes `userId`) and `MongoNoteRepository` (collection `notes`, raw `Document`, `$set` update incl. `topicId` null, sort `createdAt` desc, no `transcription` in update).
- [x] 7. Java: `NoteService` (title required, size limits, 404 "Note not found", no re-trim, no logging of fields).
- [x] 8. Java: `NoteController` at `/api/v1/notes` (201 / 204 statuses as per design).
- [x] 9. Java tests: `NoteControllerTest` (MockMvc), `MongoNoteRepositoryTest` (filters include userId, update never sets transcription/userId/createdAt, null topicId), add notes route to the 401 matrix in `JwtSecurityTest`, log-redaction case for note body.
- [x] 10. `app/actions.ts`: add `noteFormInput(formData)` helper and the Java branch in `createNote`.
- [x] 11. `app/actions.ts`: Java branch in `getNotes` (read, fall back) and `getNote` (read, fall back).
- [x] 12. `app/actions.ts`: Java branch in `updateNote` and `deleteNote` (writes, no fallback once sent, 404 -> "Note not found").
- [x] 13. Jest: extend `lib/javaApi/__tests__/config.test.ts` and `client.test.ts`; add `notesClient.test.ts`.
- [x] 14. Jest: `app/__tests__/note-actions.java.test.ts` (routing, return shapes, fallback policy, side effects, auth short-circuit, Mongo mode untouched).
- [x] 15. Docs: FEATURE_FLAGS.md, QUICK_START.md, SKILL.md, `backend/README.md` (notes contract, deploy-order warning).
- [x] 16. Run `./gradlew test` (backend), `npm test`, `npx tsc --noEmit`, `npm run build`.

## Notes
- Order: Next config/client (1-3) and Java (4-9) are independent; actions (10-12) depend on 1-3; tests 13-14 follow; docs last.
- Task 4 is a pure refactor: if any existing topic test needs editing, stop and re-evaluate.
- Do not add sanitization, trimming in Java, indexes, or any fix to the preserved quirks.
- Never read or print `.env.local`; tests use dummy secrets only.
