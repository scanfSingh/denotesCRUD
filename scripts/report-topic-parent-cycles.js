#!/usr/bin/env node

/**
 * READ-ONLY report of loops in the topic tree. It only reads; to repair one, open
 * /topics?topicId=<id> as that user, choose "No Parent" and save.
 *
 * Reports, per user (ids only, never titles or content), every topic that is its
 * own parent and every longer parent loop (each once). Subtopics hanging below a
 * loop are not listed.
 *
 * Usage:
 *   npm run topics:parent-cycles
 *   npm run topics:parent-cycles -- --user <userId>
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const { loadDotEnvLocal } = require("./report-orphan-topics");

/** Ids are compared as lowercase strings: string or ObjectId form, any hex case. */
function findParentCycles(topics) {
  const users = new Map();
  for (const t of topics) {
    const userId = String(t.userId);
    if (!users.has(userId)) users.set(userId, new Map());
    users.get(userId).set(String(t._id).toLowerCase(), String(t.parentTopicId ?? "").toLowerCase());
  }

  const report = {};
  for (const [userId, parents] of users) {
    const selfParentTopics = [];
    const parentCycles = [];
    const done = new Set();
    for (const start of parents.keys()) {
      // Follow parent links until they leave the user's topics or reach a visited one.
      const path = new Map();
      let id = start;
      while (parents.has(id) && !done.has(id) && !path.has(id)) {
        path.set(id, path.size);
        id = parents.get(id);
      }
      if (path.has(id)) {
        const loop = [...path.keys()].slice(path.get(id));
        if (loop.length === 1) {
          selfParentTopics.push(loop[0]);
        } else {
          const first = loop.indexOf([...loop].sort()[0]);
          parentCycles.push([...loop.slice(first), ...loop.slice(0, first)]);
        }
      }
      for (const visited of path.keys()) done.add(visited);
    }
    if (selfParentTopics.length > 0 || parentCycles.length > 0) {
      report[userId] = {
        selfParentTopics: selfParentTopics.sort(),
        parentCycles: parentCycles.sort((a, b) => a[0].localeCompare(b[0])),
      };
    }
  }
  return report;
}

function formatReport(report) {
  const users = Object.keys(report).sort();
  if (users.length === 0) return "No parent cycles found.";
  const lines = [];
  for (const userId of users) {
    const { selfParentTopics, parentCycles } = report[userId];
    lines.push(`user ${userId}`);
    lines.push(`  selfParentTopics: ${selfParentTopics.length}`);
    selfParentTopics.forEach((id) => lines.push(`    ${id}`));
    lines.push(`  parentCycles: ${parentCycles.length}`);
    // Each topic is followed by its parent.
    parentCycles.forEach((loop) => lines.push(`    ${[...loop, loop[0]].join(" -> ")}`));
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
      .find(filter, { projection: { userId: 1, parentTopicId: 1 } })
      .toArray();
    console.log(formatReport(findParentCycles(topics)));
  } finally {
    await client.close();
  }
}

module.exports = { findParentCycles, formatReport };

if (require.main === module) {
  main().catch((err) => {
    console.error("Report failed:", err.message);
    process.exit(1);
  });
}
