/** @jest-environment node */
import fs from "fs";
import path from "path";
import {
  MAX_NOTE_FIELD_BYTES,
  MAX_NOTE_SAVE_BYTES,
  NOTE_TOO_LARGE,
  isNoteFieldTooLarge,
  isNoteSaveTooLarge,
} from "../notes/limits";

const read = (p: string) => fs.readFileSync(path.join(__dirname, "..", "..", p), "utf8");

describe("note limits", () => {
  it("limits one field by UTF-8 bytes", () => {
    expect(isNoteFieldTooLarge(undefined)).toBe(false);
    expect(isNoteFieldTooLarge("a".repeat(MAX_NOTE_FIELD_BYTES))).toBe(false);
    expect(isNoteFieldTooLarge("a".repeat(MAX_NOTE_FIELD_BYTES + 1))).toBe(true);
    expect(isNoteFieldTooLarge("é".repeat(MAX_NOTE_FIELD_BYTES / 2 + 1))).toBe(true);
  });

  it("limits a save by the combined size, counting line breaks as 2 bytes", () => {
    const half = "a".repeat(MAX_NOTE_SAVE_BYTES / 2);
    expect(isNoteSaveTooLarge([half, half])).toBe(false);
    expect(isNoteSaveTooLarge([half, half, "a"])).toBe(true);
    expect(isNoteSaveTooLarge(["\n".repeat(MAX_NOTE_SAVE_BYTES / 2)])).toBe(false);
    expect(isNoteSaveTooLarge(["\n".repeat(MAX_NOTE_SAVE_BYTES / 2 + 1)])).toBe(true);
    expect(isNoteSaveTooLarge(["\r\n".repeat(MAX_NOTE_SAVE_BYTES / 2)])).toBe(false);
  });

  it("matches the Java service", () => {
    const java = read("backend/src/main/java/com/denotes/api/notes/NoteService.java");
    expect(java).toContain("MAX_FIELD_BYTES = 1024 * 1024;");
    expect(java).toContain(`new ApiException(400, "${NOTE_TOO_LARGE}")`);
    expect(MAX_NOTE_FIELD_BYTES).toBe(1024 * 1024);
  });

  it("matches the report script's copy", () => {
    const script = read("scripts/report-oversize-notes.js");
    expect(script).toContain("MAX_NOTE_FIELD_BYTES = 1024 * 1024;");
    expect(script).toContain("MAX_NOTE_SAVE_BYTES = MAX_NOTE_FIELD_BYTES - 4096;");
    expect(MAX_NOTE_SAVE_BYTES).toBe(MAX_NOTE_FIELD_BYTES - 4096);
  });
});
