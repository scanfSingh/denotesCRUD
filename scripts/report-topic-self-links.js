#!/usr/bin/env node

/**
 * READ-ONLY report of topics that are linked to themselves. It only reads; to
 * remove one, use Unlink on the topic in the app.
 *
 * Reports, per user (ids only, never titles or content), every topic whose
 * linkedTopics contains its own id.
 *
 * Usage:
 *   npm run topics:self-links
 *   npm run topics:self-links -- --user <userId>
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const { loadDotEnvLocal } = require("./report-orphan-topics");

/** Ids are compared as lowercase strings: string or ObjectId form, any hex case. */
function findSelfLinks(topics) {
  const report = {};
  for (const t of topics) {
    const own = String(t._id).toLowerCase();
    if ((t.linkedTopics ?? []).some((id) => String(id).toLowerCase() === own)) {
      (report[String(t.userId)] ??= []).push(String(t._id));
    }
  }
  return report;
}

function formatReport(report) {
  const users = Object.keys(report).sort();
  if (users.length === 0) return "No self-links found.";
  const lines = [];
  for (const userId of users) {
    lines.push(`user ${userId}`);
    lines.push(`  selfLinkedTopics: ${report[userId].length}`);
    report[userId].forEach((id) => lines.push(`    ${id}`));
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
    const topics = await client
      .db()
      .collection("topics")
      .find(filter, { projection: { userId: 1, linkedTopics: 1 } })
      .toArray();
    console.log(formatReport(findSelfLinks(topics)));
  } finally {
    await client.close();
  }
}

module.exports = { findSelfLinks, formatReport };

if (require.main === module) {
  main().catch((err) => {
    console.error("Report failed:", err.message);
    process.exit(1);
  });
}
