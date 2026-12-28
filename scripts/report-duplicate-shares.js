#!/usr/bin/env node

/**
 * READ-ONLY report of shares that list the same topic more than once. It only
 * reads. To clear an entry, share any topic with that friend again from the app
 * (the merge rewrites the list without repeats). This sends the usual email.
 *
 * Reports, per sharer (ids only, never titles or names), each share with a
 * repeated topic id and how many times it appears.
 *
 * Usage:
 *   npm run topics:duplicate-shares
 *   npm run topics:duplicate-shares -- --user <userId>
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const { loadDotEnvLocal } = require("./report-orphan-topics");

/** Ids are compared as lowercase strings, within one share document. */
function findDuplicateShares(shares) {
  const report = {};
  for (const share of shares) {
    const counts = new Map();
    for (const raw of share.topicIds ?? []) {
      const id = String(raw).toLowerCase();
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const [topicId, count] of counts) {
      if (count > 1) {
        (report[String(share.sharedBy)] ??= []).push({ shareId: String(share._id), topicId, count });
      }
    }
  }
  return report;
}

function formatReport(report) {
  const users = Object.keys(report).sort();
  if (users.length === 0) return "No duplicate shared topic ids found.";
  const lines = [];
  for (const userId of users) {
    lines.push(`user ${userId}`);
    lines.push(`  duplicateTopicIds: ${report[userId].length}`);
    report[userId].forEach(({ shareId, topicId, count }) =>
      lines.push(`    share ${shareId} topic ${topicId} x${count}`)
    );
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
  const filter = userArg ? { sharedBy: new ObjectId(userArg) } : {};

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const shares = await client
      .db()
      .collection("sharedTopics")
      .find(filter, { projection: { sharedBy: 1, topicIds: 1 } })
      .toArray();
    console.log(formatReport(findDuplicateShares(shares)));
  } finally {
    await client.close();
  }
}

module.exports = { findDuplicateShares, formatReport };

if (require.main === module) {
  main().catch((err) => {
    console.error("Report failed:", err.message);
    process.exit(1);
  });
}
