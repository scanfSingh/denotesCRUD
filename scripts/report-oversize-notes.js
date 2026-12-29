#!/usr/bin/env node

/**
 * READ-ONLY report of stored notes over the size limit. It only reads; to fix
 * one, shorten or delete it in the app.
 *
 * Reports, per user (ids, field names and byte counts only, never note text):
 * - fields over the per-field limit (title, content, summary, transcription);
 * - tooLargeToEdit: title + content + summary too large to be sent in one save.
 *
 * Usage:
 *   npm run notes:oversize
 *   npm run notes:oversize -- --user <userId>
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const { loadDotEnvLocal } = require("./report-orphan-topics");

// Copies of lib/notes/limits.ts (this script is plain JS); a test keeps them in step.
const MAX_NOTE_FIELD_BYTES = 1024 * 1024;
const MAX_NOTE_SAVE_BYTES = MAX_NOTE_FIELD_BYTES - 4096;

const text = (v) => (typeof v === "string" ? v : "");

/** Bytes as sent by the edit form: every line break becomes CRLF. */
function sentBytes(s) {
  const breaks = s.match(/\r\n|\r|\n/g) ?? [];
  return breaks.reduce((sum, b) => sum + 2 - b.length, Buffer.byteLength(s));
}

/** Accepts an array or a cursor. */
async function findOversizeNotes(notes) {
  const report = {};
  for await (const note of notes) {
    const fields = {};
    for (const name of ["title", "content", "summary", "transcription"]) {
      const bytes = Buffer.byteLength(text(note[name]));
      if (bytes > MAX_NOTE_FIELD_BYTES) fields[name] = bytes;
    }
    const editBytes = ["title", "content", "summary"].reduce((sum, name) => sum + sentBytes(text(note[name])), 0);
    const tooLargeToEdit = editBytes > MAX_NOTE_SAVE_BYTES ? editBytes : null;
    if (Object.keys(fields).length === 0 && tooLargeToEdit === null) continue;
    (report[String(note.userId)] ??= {})[String(note._id)] = { fields, tooLargeToEdit };
  }
  return report;
}

function formatReport(report) {
  const users = Object.keys(report).sort();
  if (users.length === 0) return "No oversize notes found.";
  const lines = [];
  for (const userId of users) {
    lines.push(`user ${userId}`);
    for (const noteId of Object.keys(report[userId]).sort()) {
      const { fields, tooLargeToEdit } = report[userId][noteId];
      lines.push(`  note ${noteId}`);
      for (const [name, bytes] of Object.entries(fields)) lines.push(`    ${name}: ${bytes} bytes`);
      if (tooLargeToEdit !== null) lines.push(`    tooLargeToEdit: ${tooLargeToEdit} bytes`);
    }
  }
  return lines.join("\n");
}

async function main() {
  loadDotEnvLocal();
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not set. Add it to .env.local or export it before running.");
    process.exit(1);
  }

  const { MongoClient, ObjectId } = require("mongodb");
  const args = process.argv.slice(2);
  const userIndex = args.indexOf("--user");
  const userArg = userIndex === -1 ? null : args[userIndex + 1];
  if (userIndex !== -1 && !/^[0-9a-f]{24}$/i.test(userArg ?? "")) {
    console.error("--user needs a 24 character user id.");
    process.exit(1);
  }
  const filter = userArg ? { userId: new ObjectId(userArg) } : {};

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const cursor = client
      .db()
      .collection("notes")
      .find(filter, { projection: { userId: 1, title: 1, content: 1, summary: 1, transcription: 1 } });
    console.log(formatReport(await findOversizeNotes(cursor)));
  } finally {
    await client.close();
  }
}

module.exports = { findOversizeNotes, formatReport };

if (require.main === module) {
  main().catch((err) => {
    console.error("Report failed:", err.message);
    process.exit(1);
  });
}
