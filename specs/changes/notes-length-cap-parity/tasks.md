# Tasks: notes-length-cap-parity

## Implementation Checklist
- [x] 1. `lib/notes/limits.ts`: `MAX_NOTE_FIELD_BYTES`, `MAX_NOTE_SAVE_BYTES`, `NOTE_TOO_LARGE`, `isNoteFieldTooLarge(value?: string)`, `isNoteSaveTooLarge(fields: string[])`; with `lib/__tests__/noteLimits.test.ts` including the Java parity checks.
- [x] 2. `app/actions.ts`: size check and Java 400 mapping in `createNote`.
- [x] 3. `app/actions.ts`: size check and Java 400 mapping in `updateNote`.
- [x] 4. `app/__tests__/note-actions.size.test.ts`.
- [x] 5. `app/audio-notes/page.tsx`: check and `try`/`catch` in `handleSubmit`.
- [x] 6. `app/audio-notes/page.tsx`: check in `handleTranscriptionComplete`.
- [x] 7. `app/audio-notes/__tests__/page.note-size.test.tsx`.
- [x] 8. `scripts/report-oversize-notes.js`, its test, and the `notes:oversize` entry in `package.json`.
- [x] 9. `NoteControllerTest.java`: exactly 1 MiB accepted on create and update; multibyte value over the byte limit but under it in characters rejected. Run `./gradlew test` in `backend/`.
- [x] 10. Add `npm run notes:oversize` to the commands in `.claude/skills/denotes-project/SKILL.md`.

## Notes
- `app/actions.ts` is a "use server" file: do not export constants or sync helpers from it.
- Measure bytes with `new Blob([s]).size`. It works in Node, browsers and jsdom; `TextEncoder` is missing in the jsdom test environment and `Buffer` should not be used in client code.
- Do not change `next.config.js` or `NoteService.java`.
- Never log note text, in the actions or in the report.
- Mock Mongo, auth and `fetch`; no real services.
