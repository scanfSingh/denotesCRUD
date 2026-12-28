#!/usr/bin/env node

/**
 * READ-ONLY report of data orphaned by earlier topic deletes. It only reads;
 * removing anything it lists is a separate, owner-approved change.
 *
 * Reports, per user (ids only, never titles or content):
 *   - topics whose parent is not a topic of the same user
 *   - notes whose topic is not a topic of the same user
 *   - shared topic ids that are not a topic of the user who shared them
 *
 * Usage:
 *   npm run topics:orphans
 *   npm run topics:orphans -- --user <userId>
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const fs = require("fs");
const path = require("path");

/** Ids are compared as strings, so string and ObjectId forms match each other. */
function findOrphans(topics, notes, shares) {
  const owned = new Set(topics.map((t) => `${t.userId}:${t._id}`));
  const report = {};
  const forUser = (userId) =>
    (report[userId] ??= { topicsMissingParent: [], notesMissingTopic: [], sharedIdsMissingTopic: [] });
  const missing = (userId, topicId) => !owned.has(`${userId}:${topicId}`);

  for (const t of topics) {
    if (t.parentTopicId && missing(t.userId, t.parentTopicId)) {
      forUser(String(t.userId)).topicsMissingParent.push(String(t._id));
    }
  }
  for (const n of notes) {
    if (n.topicId && missing(n.userId, n.topicId)) {
      forUser(String(n.userId)).notesMissingTopic.push(String(n._id));
    }
  }
  for (const share of shares) {
    for (const id of share.topicIds ?? []) {
      if (!missing(share.sharedBy, id)) continue;
      const ids = forUser(String(share.sharedBy)).sharedIdsMissingTopic;
      if (!ids.includes(String(id))) ids.push(String(id));
    }
  }
  return report;
}

function formatReport(report) {
  const users = Object.keys(report).sort();
  if (users.length === 0) return "No orphans found.";
  const lines = [];
  for (const userId of users) {
    lines.push(`user ${userId}`);
    for (const [label, ids] of Object.entries(report[userId])) {
      lines.push(`  ${label}: ${ids.length}`);
      ids.forEach((id) => lines.push(`    ${id}`));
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
  const owner = userArg ? new ObjectId(userArg) : null;
  const scope = (field) => (owner ? { [field]: owner } : {});

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db();
    const read = (name, filter, projection) => db.collection(name).find(filter, { projection }).toArray();
    const [topics, notes, shares] = await Promise.all([
      read("topics", scope("userId"), { userId: 1, parentTopicId: 1 }),
      read("notes", scope("userId"), { userId: 1, topicId: 1 }),
      read("sharedTopics", scope("sharedBy"), { sharedBy: 1, topicIds: 1 }),
    ]);
    console.log(formatReport(findOrphans(topics, notes, shares)));
  } finally {
    await client.close();
  }
}

function loadDotEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf-8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

module.exports = { findOrphans, formatReport, loadDotEnvLocal };

if (require.main === module) {
  main().catch((err) => {
    console.error("Report failed:", err.message);
    process.exit(1);
  });
}
