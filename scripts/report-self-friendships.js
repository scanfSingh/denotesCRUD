#!/usr/bin/env node

/**
 * READ-ONLY report of friend requests sent to oneself. It only reads; to clear
 * one, use Remove (self friendship) or Reject (pending request) in the app.
 *
 * Reports, per user (ids only, never names or emails), every friendRequests
 * document whose from and to are the same user, grouped by status. "accepted"
 * rows are self friendships, "pending" are open self requests, "rejected" are
 * inert.
 *
 * Usage:
 *   npm run friends:self
 *   npm run friends:self -- --user <userId>
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const { loadDotEnvLocal } = require("./report-orphan-topics");

/** Ids are compared as lowercase strings: string or ObjectId form, any hex case. */
function findSelfRequests(requests) {
  const report = {};
  for (const r of requests) {
    if (!r.from || !r.to) continue;
    const from = String(r.from).toLowerCase();
    if (from !== String(r.to).toLowerCase()) continue;
    ((report[from] ??= {})[String(r.status)] ??= []).push(String(r._id));
  }
  return report;
}

function formatReport(report) {
  const users = Object.keys(report).sort();
  if (users.length === 0) return "No self friend requests or self friendships found.";
  const lines = [];
  for (const userId of users) {
    lines.push(`user ${userId}`);
    for (const status of Object.keys(report[userId]).sort()) {
      lines.push(`  ${status}: ${report[userId][status].length}`);
      report[userId][status].forEach((id) => lines.push(`    ${id}`));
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
  const filter = userArg ? { from: new ObjectId(userArg) } : {};

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const requests = await client
      .db()
      .collection("friendRequests")
      .find(filter, { projection: { from: 1, to: 1, status: 1 } })
      .toArray();
    console.log(formatReport(findSelfRequests(requests)));
  } finally {
    await client.close();
  }
}

module.exports = { findSelfRequests, formatReport };

if (require.main === module) {
  main().catch((err) => {
    console.error("Report failed:", err.message);
    process.exit(1);
  });
}
