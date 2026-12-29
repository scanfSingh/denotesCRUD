// Note size limits, shared by the server actions and the client page.
// Keep in step with MAX_FIELD_BYTES in backend/.../notes/NoteService.java and with
// scripts/report-oversize-notes.js (enforced by lib/__tests__/noteLimits.test.ts).

/** Max UTF-8 bytes of one note text field. */
export const MAX_NOTE_FIELD_BYTES = 1024 * 1024;

/**
 * Max combined bytes of the fields sent in one save. Next.js refuses server action
 * bodies over 1 MB before app code runs; the margin covers multipart overhead.
 */
export const MAX_NOTE_SAVE_BYTES = MAX_NOTE_FIELD_BYTES - 4096;

export const NOTE_TOO_LARGE = "Note is too large";

const utf8Bytes = (s: string) => new Blob([s]).size;

export function isNoteFieldTooLarge(value?: string): boolean {
  return utf8Bytes(value ?? "") > MAX_NOTE_FIELD_BYTES;
}

/** Line breaks count as 2 bytes: multipart encoding turns them into CRLF. */
export function isNoteSaveTooLarge(fields: string[]): boolean {
  const total = fields.reduce((sum, f) => sum + utf8Bytes(f.replace(/\r\n|\r|\n/g, "\r\n")), 0);
  return total > MAX_NOTE_SAVE_BYTES;
}
