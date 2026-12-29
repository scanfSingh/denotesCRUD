# Proposal: notes-length-cap-parity

## Problem Statement
The Java notes service limits each note text field (title, content, summary, transcription) to 1 MiB of UTF-8 (1,048,576 bytes) and answers 400 `Note is too large`. The Mongo path in `app/actions.ts` (`createNote`, `updateNote`) has no such check, so the two backends follow different rules in code.

The practical effect is smaller than "any size can be stored", and it is important to say so. Next.js caps the whole body of a server action request at 1 MB (1,048,576 bytes) by default, and `next.config.js` does not change it (read in `node_modules/next/dist/server/app-render/action-handler.js`; not run). The only callers of `createNote` / `updateNote` are server action calls from `app/audio-notes/page.tsx`, so a field over 1 MiB cannot arrive from the browser in either mode. What a user can hit today is different:

- Editing a note with more than about 1 MB of text: the action request is refused (413) before any app code runs. `handleSubmit` has no `try`/`catch`, so no message is shown.
- Saving a very long transcription: the same refusal, shown as a generic or framework error. The request carries the text twice (`content` and `transcription`), so this starts at about 512 KB of transcript.
- In Java mode, a `Note is too large` answer would be turned into "Failed to create note" / "Failed to update note".

## Goals
- The Mongo path enforces the same per-field limit with the same message as Java, from one TS constants module.
- A user whose note is too large to save sees `Note is too large` and keeps what they typed.
- A read-only report finds stored notes that are over the limit or too large to edit.
- Tests keep the TS and Java limits and messages in step.

## Non-Goals
- Raising `serverActions.bodySizeLimit`, or changing any Next.js config.
- Changing the Java limit, the Java production code or the API contract.
- `maxLength` attributes or a character counter.
- Truncating, migrating or repairing stored notes.
- Caps on `topicId`, or on topics, tasks and subjects.
- Limits on the audio API routes. They write no notes.
- New env vars or feature flags.

## Acceptance Criteria
- [ ] 1. In Mongo mode, `createNote` with a trimmed title, content, summary or transcription over 1,048,576 UTF-8 bytes returns `{ success: false, error: "Note is too large" }`; nothing is written, revalidated or re-indexed.
- [ ] 2. In Mongo mode, `updateNote` with a trimmed title, content or summary over the limit returns the same result and leaves the stored note unchanged.
- [ ] 3. A field of exactly 1,048,576 bytes passes the server check. The limit counts bytes, not characters, and applies after trimming.
- [ ] 4. A blank title still returns `Title is required`, even when another field is over the limit.
- [ ] 5. In Java mode, both actions return `Note is too large` for an over-limit field without calling Java, and also when Java itself answers 400 `Note is too large`.
- [ ] 6. On `/audio-notes`, pressing "Update Note" on a note whose title, content and summary together are too large to send shows `Note is too large`. No save is attempted, and the form stays open with the text intact. After shortening the text, the save goes through.
- [ ] 7. A transcription too large to save shows `Note is too large`, no note is created, and nothing is truncated.
- [ ] 8. If `updateNote` throws, the page shows "Failed to update note" and keeps the form open.
- [ ] 9. `npm run notes:oversize` lists, by user and note id only, notes with a field over the limit and notes too large to edit. It writes nothing.
- [ ] 10. The TS constants, the report script's copy and `NoteService.java` agree on the limit and the message, enforced by a test.

## Background
- Java constants: `backend/src/main/java/com/denotes/api/notes/NoteService.java`. `MAX_FIELD_BYTES = 1024 * 1024` (line 14); `checkSize` throws `ApiException(400, "Note is too large")`; `requireTitle` returns `Title is required` before any size check. `update` checks title, content and summary (not transcription). `topicId` has no size check.
- `noteFormInput` in `app/actions.ts` already trims the fields the same way the Mongo path does.
- Writers of note title/content: only `createNote` and `updateNote`. `lib/jobReady/cvTopicStore.ts` only detaches or deletes notes. `app/api/audio/transcribe/route.ts` and `app/api/audio/process/route.ts` return text and write nothing to `notes`. `app/audio-notes` has no server actions of its own.
- Client: the edit form in `app/audio-notes/page.tsx` has no `maxLength` and no counter.
