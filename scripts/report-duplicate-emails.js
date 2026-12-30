#!/usr/bin/env node

/**
 * READ-ONLY report of accounts that share an email address: groups with exactly
 * the same address, and groups whose addresses differ only in the case of A to Z.
 * Prints account ids and counts, never addresses.
 *
 * Usage:
 *   npm run users:duplicate-emails
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const { loadDotEnvLocal } = require("./report-orphan-topics");

/** Same rule as foldAddress in lib/security/addressKey.ts. */
const foldAddress = (email) => email.replace(/[A-Z]/g, (c) => c.toLowerCase());

/** `same`: accounts with one spelling. `caseOnly`: all accounts of an address that has several spellings. */
function findDuplicateEmails(users) {
  const groups = new Map();
  for (const { _id, email } of users) {
    if (typeof email !== "string" || !email) continue;
    const key = foldAddress(email);
    const group = groups.get(key) ?? { ids: [], spellings: new Set() };
    group.ids.push(String(_id));
    group.spellings.add(email);
    groups.set(key, group);
  }
  const report = { same: [], caseOnly: [] };
  for (const { ids, spellings } of groups.values()) {
    if (spellings.size > 1) report.caseOnly.push(ids);
    else if (ids.length > 1) report.same.push(ids);
  }
  return report;
}

function formatGroups(title, groups) {
  if (groups.length === 0) return [];
  return [
    `${title}: ${groups.length} ${groups.length === 1 ? "group" : "groups"}`,
    ...groups.map((ids) => `  ${ids.length} accounts: ${ids.join(", ")}`),
  ];
}

function formatReport({ same, caseOnly }) {
  const lines = [...formatGroups("Same address", same), ...formatGroups("Different only in letter case", caseOnly)];
  return lines.length > 0 ? lines.join("\n") : "No accounts share an address.";
}

async function main() {
  loadDotEnvLocal();
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not set. Add it to .env.local or export it before running.");
    process.exitCode = 1;
    return;
  }

  try {
    const { MongoClient } = require("mongodb");
    const client = new MongoClient(uri);
    try {
      await client.connect();
      const users = await client.db().collection("users").find({}, { projection: { email: 1 } }).toArray();
      console.log(formatReport(findDuplicateEmails(users)));
    } finally {
      await client.close();
    }
  } catch (error) {
    // Only the name: a message can contain connection details.
    console.error(`Report failed: ${error instanceof Error ? error.name : "unknown error"}`);
    process.exitCode = 1;
  }
}

module.exports = { findDuplicateEmails, formatReport, main };

if (require.main === module) main();
