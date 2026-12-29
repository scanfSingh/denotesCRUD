/** @jest-environment node */
import fs from "fs";
import path from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findOversizeNotes, formatReport } = require("../report-oversize-notes");

const MAX = 1024 * 1024;
const SAVE = MAX - 4096;
const big = "a".repeat(MAX + 1);

describe("findOversizeNotes", () => {
  it("reports each field over the limit, by user and note id, with byte counts", async () => {
    const report = await findOversizeNotes([
      { _id: "n1", userId: "u1", title: big },
      { _id: "n2", userId: "u1", content: big },
      { _id: "n3", userId: "u2", summary: "é".repeat(MAX / 2 + 1) },
      { _id: "n4", userId: "u2", title: "private title", transcription: big },
    ]);
    expect(report.u1.n1.fields).toEqual({ title: MAX + 1 });
    expect(report.u1.n2.fields).toEqual({ content: MAX + 1 });
    expect(report.u2.n3.fields).toEqual({ summary: MAX + 2 });
    expect(report.u2.n4).toEqual({ fields: { transcription: MAX + 1 }, tooLargeToEdit: null });
    const output = formatReport(report);
    expect(output).toContain(`user u1\n  note n1\n    title: ${MAX + 1} bytes`);
    expect(output).toContain(`  note n4\n    transcription: ${MAX + 1} bytes`);
    expect(output).not.toContain("private title");
    expect(output).not.toContain("aaaa");
  });

  it("flags notes too large to edit, counting line breaks as 2 bytes", async () => {
    const half = "a".repeat(SAVE / 2);
    const report = await findOversizeNotes([
      { _id: "at", userId: "u", content: half, summary: half },
      { _id: "over", userId: "u", title: "t", content: half, summary: half },
      { _id: "lines", userId: "u", content: "\n".repeat(SAVE / 2 + 1) },
      { _id: "crlf", userId: "u", content: "\r\n".repeat(SAVE / 2) },
    ]);
    expect(report.u).toEqual({
      over: { fields: {}, tooLargeToEdit: SAVE + 1 },
      lines: { fields: {}, tooLargeToEdit: SAVE + 2 },
    });
  });

  it("treats missing and non-string fields as empty, and reports clean data", async () => {
    const report = await findOversizeNotes([{ _id: "n", userId: "u", title: 5, content: null }]);
    expect(report).toEqual({});
    expect(formatReport(report)).toBe("No oversize notes found.");
  });

  it("has no write operations in its source", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "report-oversize-notes.js"), "utf8");
    expect(source).not.toMatch(/\.\s*(insert|update|delete|drop|bulkWrite|replace|rename|save|remove)\w*\s*\(/i);
    expect(source).not.toMatch(/findOneAnd|createIndex|aggregate|\$set|\$unset|\$out|\$merge/i);
  });
});
