# Design: notes-length-cap-parity

## Approach
Add `lib/notes/limits.ts` with the limit, the message and two pure helpers. `createNote` and `updateNote` check the trimmed values (from the existing `noteFormInput`) before choosing Mongo or Java, so both modes behave the same. The Java per-field rule is copied exactly, including for unchanged values on update.

Because Next.js refuses server action requests over 1 MB before app code runs, the server check alone would never show a browser user anything. The page therefore checks the combined size of the fields before calling the action, and shows the same message.

### Server check (per field, Java parity)
In both actions, after the session check and before `isJavaNotesEnabled()`:

```ts
const input = noteFormInput(formData, forUpdate);
if (input.title && [input.title, input.content, input.summary, input.transcription].some(isNoteFieldTooLarge)) {
  return { success: false, error: NOTE_TOO_LARGE };
}
```

The `input.title &&` guard leaves the existing `Title is required` branches to handle a blank title first. `updateNote` input has no `transcription`, so the helper must treat `undefined` as fine. Also map `JavaApiHttpError` 400 with message `NOTE_TOO_LARGE` in both Java catch blocks, next to the `Title is required` mapping.

### Client check (whole request)
`isNoteSaveTooLarge(fields)` sums the UTF-8 bytes of all fields sent, counting every line break as 2 bytes (multipart encoding turns them into CRLF), and compares with `MAX_NOTE_SAVE_BYTES = MAX_NOTE_FIELD_BYTES - 4096` (room for multipart overhead). A save over this cannot reach the server.

- `handleSubmit`: check `title, content, summary`; if too large, `setError(NOTE_TOO_LARGE)` and return, leaving the form as is. Wrap the `updateNote` call in `try`/`catch` that sets "Failed to update note".
- `handleTranscriptionComplete`: check `title, content, summary, transcription` just before `createNote`; if too large, `setError(NOTE_TOO_LARGE)` and return (the existing `finally` clears the spinner). If an AI limit message is also pending, the size error wins.

### Existing over-cap notes
"Save unchanged" is not possible: the edit form resends every field, and a body over 1 MB is refused by Next.js whether or not it changed. So the page explains instead: `Note is too large`, form kept open, user shortens and saves. Viewing, listing, downloading and deleting are unaffected. A stored transcription over the limit does not block edits, since updates do not send it.

### Over-limit transcription: reject
Recommended: reject, matching Java. Truncating would silently drop speech. Reaching the limit takes about 512 KB of transcript (many hours of continuous speech), so the lost-transcript cost of rejecting is theoretical.

### maxLength / counter: none
`maxLength` counts UTF-16 units, not bytes, and silently cuts pasted text. A counter for a 1 MiB limit would be noise on every note.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/notes/limits.ts | new | constants and helpers; safe to import from client code |
| app/actions.ts | modify | `createNote`, `updateNote` |
| app/audio-notes/page.tsx | modify | `handleSubmit`, `handleTranscriptionComplete` |
| scripts/report-oversize-notes.js | new | follows `scripts/report-self-friendships.js` |
| package.json | modify | script `notes:oversize` |
| .claude/skills/denotes-project/SKILL.md | modify | list the command |
| backend/src/test/java/com/denotes/api/notes/NoteControllerTest.java | modify | boundary tests only |
| lib/__tests__/noteLimits.test.ts | new | helpers and parity |
| app/__tests__/note-actions.size.test.ts | new | mocks as in `app/__tests__/note-actions.java.test.ts` |
| app/audio-notes/__tests__/page.note-size.test.tsx | new | mocks as in `app/audio-notes/__tests__/page.api-status.test.tsx` |
| scripts/__tests__/report-oversize-notes.test.ts | new | |

## Data Model
None. The report reads `notes`.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `createNote` | yes (unchanged) | FormData: title, content, summary, transcription, topicId | adds `{ success: false, error: "Note is too large" }` |
| `updateNote` | yes (unchanged) | note id; FormData: title, content, summary, topicId | adds the same result |

## Report script
`findOversizeNotes(notes)` and `formatReport(report)` are exported; `main` takes `--user <id>` like the other reports, projects only `userId, title, content, summary, transcription`, iterates the cursor, and prints ids, field names and byte counts, never text. Two categories per note:
- fields over 1,048,576 bytes (all four fields);
- `tooLargeToEdit`: title + content + summary over `MAX_NOTE_SAVE_BYTES`, line breaks counted as 2.

Non-string or missing fields count as empty. The script is plain JS, so it holds its own copy of the two numbers; the parity test covers it. Clean result: `No oversize notes found.`

## UI
No new components. The existing red error banner in `app/audio-notes/page.tsx` shows the message.

## Feature Flag / Env
None.
