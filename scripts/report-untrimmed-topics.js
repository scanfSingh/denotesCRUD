#!/usr/bin/env node

/**
 * READ-ONLY report of topics whose stored title or description has leading or
 * trailing whitespace (the JavaScript `trim()` set). It only reads, and it does
 * not check sanitisation. To fix a topic, open it and save; a title that trims
 * to empty needs a new title.
 *
 * Reports, per user, topic ids and field names only, never topic text.
 *
 * Usage:
 *   npm run topics:untrimmed
 *   npm run topics:untrimmed -- --user <userId>
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const { loadDotEnvLocal } = require("./report-orphan-topics");

/** Accepts an array or a cursor. */
async function findUntrimmedTopics(topics) {
  const report = {};
  for await (const topic of topics) {
    const flags = ["title", "description"].filter(
      (name) => typeof topic[name] === "string" && topic[name] !== topic[name].trim()
    );
    if (typeof topic.title === "string" && topic.title.trim() === "") flags.push("emptyTitle");
    if (flags.length === 0) continue;
    (report[String(topic.userId)] ??= {})[String(topic._id)] = flags;
  }
  return report;
}

function formatReport(report) {
  const users = Object.keys(report).sort();
  if (users.length === 0) return "No untrimmed topic text found.";
  const lines = [];
  for (const userId of users) {
    lines.push(`user ${userId}`);
    for (const topicId of Object.keys(report[userId]).sort()) {
      lines.push(`  topic ${topicId}: ${report[userId][topicId].join(", ")}`);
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
      .collection("topics")
      .find(filter, { projection: { userId: 1, title: 1, description: 1 } });
    console.log(formatReport(await findUntrimmedTopics(cursor)));
  } finally {
    await client.close();
  }
}

module.exports = { findUntrimmedTopics, formatReport };

if (require.main === module) {
  main().catch((err) => {
    console.error("Report failed:", err.message);
    process.exit(1);
  });
}
