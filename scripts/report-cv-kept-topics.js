#!/usr/bin/env node

/**
 * READ-ONLY report of CV topics that the earlier description-only rule would
 * delete ("Delete topics I haven't edited") and the current rule keeps. It only
 * reads.
 *
 * Reports, per user, topic ids and reason codes only, never topic text.
 *
 * Usage:
 *   npm run cv:kept-topics
 *   npm run cv:kept-topics -- --user <userId>
 *
 * Env vars (from .env.local for local dev, or exported): MONGODB_URI
 */
const { createHash } = require("crypto");
const { loadDotEnvLocal } = require("./report-orphan-topics");

// The helpers down to `cvTopicEditReasons` copy lib/jobReady/cvEdits.ts and what
// it uses, because plain Node cannot import the TS modules. Keep them in step;
// scripts/__tests__/report-cv-kept-topics.test.ts checks parity.

const sha256Hex = (text) => createHash("sha256").update(text).digest("hex");
const normalizeTopicKey = (topic) => String(topic ?? "").trim().replace(/\s+/g, " ").toLowerCase();

const VOID_TAGS = new Set(["hr", "br", "img", "input", "meta", "link", "source", "wbr"]);
const TOKEN_RE = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g;

function plainText(html) {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Splits HTML into root-level chunks whose concatenation is exactly the input. */
function splitRootNodes(html) {
  const nodes = [];
  let depth = 0;
  let nodeStart = 0;
  let rootTag = "";
  const push = (end, tag) => {
    const chunk = html.slice(nodeStart, end);
    nodes.push({ html: chunk, tag, text: plainText(chunk) });
    nodeStart = end;
  };

  for (const m of html.matchAll(TOKEN_RE)) {
    const tokenStart = m.index;
    const tokenEnd = tokenStart + m[0].length;
    if (m[0].startsWith("<!--")) continue;
    const closing = m[1] === "/";
    const name = m[2].toLowerCase();
    const selfClosing = m[3] === "/" || VOID_TAGS.has(name);

    if (depth === 0) {
      if (closing) continue;
      if (tokenStart > nodeStart) push(tokenStart, "");
      rootTag = name;
      if (selfClosing) push(tokenEnd, name);
      else depth = 1;
    } else if (closing) {
      depth -= 1;
      if (depth === 0) push(tokenEnd, rootTag);
    } else if (!selfClosing) depth += 1;
  }
  if (nodeStart < html.length) push(html.length, depth === 0 ? "" : rootTag);
  return nodes;
}

function stripInterviewFeedback(html) {
  const nodes = splitRootNodes(html);
  const heading = nodes.findIndex((n) => n.tag === "h2" && n.text === "Interview feedback");
  if (heading < 0) return html;
  const start = heading > 0 && nodes[heading - 1].tag === "hr" ? heading - 1 : heading;
  return nodes
    .slice(0, start)
    .map((n) => n.html)
    .join("");
}

function isCvDescriptionUntouched(doc) {
  const hash = sha256Hex(doc.description || "");
  return hash === doc.cvDescriptionHash || hash === doc.cvFeedbackHash;
}

/** The earlier rule: it ignored everything from the feedback heading on. */
function isUneditedByEarlierRule(doc) {
  return (
    Boolean(doc.cvDescriptionHash) &&
    sha256Hex(stripInterviewFeedback(doc.description || "")) === doc.cvDescriptionHash
  );
}

function cvTopicEditReasons(doc, cvSubjectIds) {
  const reasons = [];
  const title = String(doc.title ?? "");
  const legacy = !doc.cvTitleHash;

  if (!isCvDescriptionUntouched(doc)) reasons.push("description");
  const titleChanged = legacy
    ? !doc.cvKey || normalizeTopicKey(title) !== doc.cvKey
    : sha256Hex(title) !== doc.cvTitleHash;
  if (titleChanged) reasons.push("title");
  if (doc.parentTopicId != null && doc.parentTopicId !== "") reasons.push("parent");
  if (!doc.subjectId || !cvSubjectIds.has(String(doc.subjectId))) reasons.push("subject");
  if (doc.linkedTopics && doc.linkedTopics.length > 0) reasons.push("links");
  if (doc.cvEdited === true) reasons.push("detached");
  if (
    legacy &&
    (!doc.createdAt || !doc.updatedAt || new Date(doc.createdAt).getTime() !== new Date(doc.updatedAt).getTime())
  ) {
    reasons.push("saved");
  }
  return reasons;
}

/** `topics` are CV topics, `subjects` CV subjects, of any number of users. */
function findKeptTopics(topics, subjects) {
  const subjectIds = new Map();
  for (const subject of subjects) {
    const userId = String(subject.userId);
    if (!subjectIds.has(userId)) subjectIds.set(userId, new Set());
    subjectIds.get(userId).add(String(subject._id));
  }
  const report = {};
  for (const topic of topics) {
    const userId = String(topic.userId);
    const reasons = cvTopicEditReasons(topic, subjectIds.get(userId) ?? new Set());
    if (reasons.length === 0 || !isUneditedByEarlierRule(topic)) continue;
    (report[userId] ??= {})[String(topic._id)] = reasons;
  }
  return report;
}

function formatReport(report) {
  const users = Object.keys(report).sort();
  if (users.length === 0) return "No CV topics affected.";
  const lines = [];
  for (const userId of users) {
    lines.push(`user ${userId}`);
    for (const topicId of Object.keys(report[userId]).sort()) {
      lines.push(`  topic ${topicId}: ${report[userId][topicId].join(", ")}`);
    }
  }
  return lines.join("\n");
}

const TOPIC_FIELDS = [
  "userId",
  "title",
  "description",
  "cvKey",
  "cvTitleHash",
  "cvDescriptionHash",
  "cvFeedbackHash",
  "parentTopicId",
  "subjectId",
  "linkedTopics",
  "cvEdited",
  "createdAt",
  "updatedAt",
];

/** Reads the CV topics and subjects, of one user when `userId` is given. */
async function readReport(db, userId) {
  const filter = { source: "cv", ...(userId ? { userId } : {}) };
  const read = (name, fields) =>
    db
      .collection(name)
      .find(filter, { projection: Object.fromEntries(fields.map((f) => [f, 1])) })
      .toArray();
  const [topics, subjects] = await Promise.all([read("topics", TOPIC_FIELDS), read("subjects", ["userId"])]);
  return findKeptTopics(topics, subjects);
}

/** The `--user` value, null when absent. Throws on anything but a 24 character id. */
function parseUserArg(args) {
  const index = args.indexOf("--user");
  if (index === -1) return null;
  const value = args[index + 1] ?? "";
  if (!/^[0-9a-f]{24}$/i.test(value)) throw new Error("--user needs a 24 character user id.");
  return value;
}

async function main() {
  loadDotEnvLocal();
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not set. Add it to .env.local or export it before running.");
    process.exit(1);
  }

  const { MongoClient, ObjectId } = require("mongodb");
  const userArg = parseUserArg(process.argv.slice(2));

  const client = new MongoClient(uri);
  try {
    await client.connect();
    console.log(formatReport(await readReport(client.db(), userArg ? new ObjectId(userArg) : null)));
  } finally {
    await client.close();
  }
}

module.exports = { cvTopicEditReasons, isUneditedByEarlierRule, findKeptTopics, formatReport, readReport, parseUserArg };

if (require.main === module) {
  main().catch((err) => {
    console.error("Report failed:", err.message);
    process.exit(1);
  });
}
