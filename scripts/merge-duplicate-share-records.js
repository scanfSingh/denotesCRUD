#!/usr/bin/env node

/**
 * WRITES DATA, only with --apply. Run by the owner; never by the app, CI or
 * deploy. Without --apply it prints what it would merge and writes nothing.
 *
 * For each (sharer, recipient) pair with more than one `sharedTopics` record,
 * the oldest record is kept and receives the union of all their topic ids; the
 * others are removed. A record that changes while the script runs is not
 * removed: run it again. It does not create the unique index; the app does that
 * on the next share. Output is ids only.
 *
 * Usage:
 *   npm run topics:merge-share-records
 *   npm run topics:merge-share-records -- --apply
 *   npm run topics:merge-share-records -- --user <userId> [--apply]
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const { loadDotEnvLocal } = require("./report-orphan-topics");

const createdTime = (share) => (share.createdAt ? new Date(share.createdAt).getTime() : Infinity);

/** Oldest first; ties (and records without createdAt) by _id. */
function byAge(a, b) {
  const x = createdTime(a);
  const y = createdTime(b);
  if (x !== y) return x < y ? -1 : 1;
  return String(a._id).localeCompare(String(b._id));
}

/** One plan per pair with more than one record. */
function planMerges(shares) {
  const pairs = new Map();
  for (const share of shares) {
    const key = `${String(share.sharedBy)} ${String(share.sharedWith)}`.toLowerCase();
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(share);
  }
  return Array.from(pairs.values())
    .filter((records) => records.length > 1)
    .map((records) => {
      const [keeper, ...extras] = [...records].sort(byAge);
      return { sharedBy: keeper.sharedBy, sharedWith: keeper.sharedWith, keeper, extras };
    });
}

/**
 * Copy into the keeper first, then delete, so a crash loses nothing. The delete
 * matches the topic ids that were read, so a changed record survives.
 */
async function applyMerges(collection, plans) {
  const removed = [];
  const skipped = [];
  for (const { keeper, extras } of plans) {
    for (const extra of extras) {
      const { matchedCount } = await collection.updateOne(
        { _id: keeper._id },
        { $addToSet: { topicIds: { $each: extra.topicIds ?? [] } } }
      );
      if (!matchedCount) {
        skipped.push({ shareId: String(keeper._id), reason: "kept record is gone; pair left as is" });
        break;
      }
      const { deletedCount } = await collection.deleteOne({ _id: extra._id, topicIds: extra.topicIds ?? null });
      if (deletedCount) removed.push(String(extra._id));
      else skipped.push({ shareId: String(extra._id), reason: "changed or gone; run again" });
    }
  }
  return { removed, skipped };
}

function formatPlans(plans) {
  if (plans.length === 0) return "No duplicate share records found.";
  return plans
    .map(({ sharedBy, sharedWith, keeper, extras }) =>
      [
        `user ${sharedBy} sharedWith ${sharedWith}`,
        `  keep ${keeper._id}`,
        ...extras.map((extra) => `  merge and remove ${extra._id}`),
      ].join("\n")
    )
    .join("\n");
}

function formatResult({ removed, skipped }) {
  return [
    `removed: ${removed.length}`,
    ...removed.map((id) => `  ${id}`),
    `skipped: ${skipped.length}`,
    ...skipped.map(({ shareId, reason }) => `  ${shareId}: ${reason}`),
  ].join("\n");
}

async function run({ collection, apply, filter = {}, log = console.log }) {
  const shares = await collection
    .find(filter, { projection: { sharedBy: 1, sharedWith: 1, topicIds: 1, createdAt: 1 } })
    .toArray();
  const plans = planMerges(shares);
  log(formatPlans(plans));
  if (!apply) {
    if (plans.length > 0) log("Dry run: nothing was changed. Add --apply to merge.");
    return null;
  }
  const result = await applyMerges(collection, plans);
  log(formatResult(result));
  return result;
}

/** Unknown arguments are rejected so a mistyped flag never runs silently. */
function parseArgs(args) {
  let apply = false;
  let user = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--apply") apply = true;
    else if (args[i] === "--user") {
      user = args[++i] ?? "";
      if (!/^[0-9a-f]{24}$/i.test(user)) throw new Error("--user needs a 24 character user id.");
    } else throw new Error(`Unknown argument: ${args[i]}`);
  }
  return { apply, user };
}

async function main() {
  const { apply, user } = parseArgs(process.argv.slice(2));
  loadDotEnvLocal();
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not set. Add it to .env.local or export it before running.");
    process.exit(1);
  }

  const { MongoClient, ObjectId } = require("mongodb");
  const client = new MongoClient(uri);
  try {
    await client.connect();
    await run({
      collection: client.db().collection("sharedTopics"),
      apply,
      filter: user ? { sharedBy: new ObjectId(user) } : {},
    });
  } finally {
    await client.close();
  }
}

module.exports = { planMerges, applyMerges, run, parseArgs };

if (require.main === module) {
  main().catch((err) => {
    console.error("Merge failed:", err.message);
    process.exit(1);
  });
}
