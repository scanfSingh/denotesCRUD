# Test Plan: notes-length-cap-parity

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Create over limit (Mongo) | each of the four fields in turn returns the message; no `insertOne`, revalidate or re-index | app/__tests__/note-actions.size.test.ts | mongodb, auth, next/cache, rag ingest |
| 2 | Update over limit (Mongo) | each of title, content, summary returns the message; no `updateOne` | app/__tests__/note-actions.size.test.ts | same |
| 3 | Boundary, bytes, trim | exactly 1 MiB saves; 1 MiB + 1 fails; multibyte text under 1 Mi characters but over in bytes fails; over only because of edge whitespace saves | app/__tests__/note-actions.size.test.ts; lib/__tests__/noteLimits.test.ts; NoteControllerTest.java | same |
| 4 | Title required wins | blank title plus huge content returns `Title is required` | app/__tests__/note-actions.size.test.ts | same |
| 5 | Java mode | over-limit input: no `fetch`; a mocked Java 400 `Note is too large` returns the same message on create and update | app/__tests__/note-actions.size.test.ts | fetch, auth |
| 6 | Edit too large on the page | open a note, Edit, Update: message shown, `updateNote` not called, textarea value unchanged; also for two fields each under the per-field limit; after shortening, `updateNote` is called | app/audio-notes/__tests__/page.note-size.test.tsx | app/actions, ProtectedRoute, Navigation, AudioRecorder, flags |
| 7 | Transcription too large | invoke the mocked recorder with about 600 KB: message shown, `createNote` not called; a short one is saved untruncated | app/audio-notes/__tests__/page.note-size.test.tsx | same, plus fetch for /api/audio/process |
| 8 | Update throws | `updateNote` rejects: "Failed to update note", form still open | app/audio-notes/__tests__/page.note-size.test.tsx | same |
| 9 | Report | pure functions: each field, `tooLargeToEdit`, line-break counting, ids only, clean message; source has no write operations (as in the existing report tests) | scripts/__tests__/report-oversize-notes.test.ts | none |
| 10 | Parity | read `NoteService.java` and the script: limit expression and message match `lib/notes/limits.ts` | lib/__tests__/noteLimits.test.ts | fs |

## Notes
- Not unit-testable: the Next.js 1 MB server action limit itself, and therefore that `MAX_NOTE_SAVE_BYTES` leaves enough overhead. Optional manual check in `npm run dev`: save a note with about 1,000,000 bytes of content (succeeds) and about 1,100,000 (shows `Note is too large`).
- The report against a real database is an owner-run step; tests use in-memory documents only.
