/**
 * Direct Mongo access for CV-generated subjects and topics. These are
 * ordinary `subjects` / `topics` documents plus `source: "cv"`, a stable
 * `cvKey` and `cvDescriptionHash` (sha256 of the generated HTML, so a later
 * edit is detectable). Everything is scoped by user id.
 */
import { ObjectId } from "mongodb";
import client from "@/lib/mongodb";
import { ensureAppIndexes } from "@/lib/db/indexes";
import { scheduleUserContentReindex } from "@/lib/rag/ingest";
import { CV_SUBJECT_TITLE } from "./config";
import { sha256Hex } from "./cvPlanner";
import { isCvTopicUnedited } from "./feedbackSection";

async function getDb() {
  const mongoClient = await client.connect();
  const db = mongoClient.db();
  await ensureAppIndexes(db);
  return db;
}

/**
 * Finds the user's single `source:"cv"` subject or creates it. Returns its id.
 * Uses an atomic upsert so near-simultaneous first calls do not both insert;
 * the lookup takes the oldest match so any stray duplicate still resolves to
 * one subject.
 */
export async function ensureCvSubject(userId: string): Promise<string> {
  const db = await getDb();
  const subjects = db.collection("subjects");
  const uid = new ObjectId(userId);
  const now = new Date();
  await subjects.updateOne(
    { userId: uid, source: "cv" },
    {
      $setOnInsert: {
        title: CV_SUBJECT_TITLE,
        description: "Study topics generated from your CV.",
        color: "#6366f1",
        source: "cv",
        userId: uid,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true }
  );
  const subject = await subjects.findOne({ userId: uid, source: "cv" }, { sort: { _id: 1 } });
  if (!subject) throw new Error("Failed to ensure CV subject");
  return subject._id.toString();
}

export interface CvTopicRecord {
  id: string;
  title: string;
  cvKey: string;
  description: string;
  descriptionHash?: string;
}

export async function listCvTopics(userId: string): Promise<CvTopicRecord[]> {
  const db = await getDb();
  const docs = await db
    .collection("topics")
    .find({ userId: new ObjectId(userId), source: "cv" })
    .toArray();
  return docs.map((d) => ({
    id: d._id.toString(),
    title: d.title,
    cvKey: d.cvKey,
    description: d.description || "",
    descriptionHash: d.cvDescriptionHash,
  }));
}

/** Lightweight CV topic list (no descriptions) for matching answers to topics, CV order. */
export async function listCvTopicsForMatching(
  userId: string
): Promise<{ id: string; title: string; cvKey: string }[]> {
  const db = await getDb();
  const docs = await db
    .collection("topics")
    .find({ userId: new ObjectId(userId), source: "cv" }, { projection: { title: 1, cvKey: 1 } })
    .sort({ _id: 1 })
    .toArray();
  return docs
    .filter((d) => typeof d.cvKey === "string" && d.cvKey)
    .map((d) => ({ id: d._id.toString(), title: String(d.title ?? ""), cvKey: d.cvKey as string }));
}

export interface CvTopicInput {
  title: string;
  cvKey: string;
  html: string;
}

export type InsertResult =
  | { status: "inserted"; topicId: string }
  | { status: "exists" | "skipped" };

/**
 * Inserts one CV topic unless its `cvKey` is tombstoned ("skipped") or the
 * user already has a CV topic with it ("exists"; never overwritten).
 * Does not trigger re-indexing: use insertCvTopicsBatch for that.
 */
export async function insertCvTopic(
  userId: string,
  subjectId: string,
  input: CvTopicInput,
  dismissedKeys: string[] = []
): Promise<InsertResult> {
  if (dismissedKeys.includes(input.cvKey)) return { status: "skipped" };

  const db = await getDb();
  const topics = db.collection("topics");
  const uid = new ObjectId(userId);

  const existing = await topics.findOne({ userId: uid, source: "cv", cvKey: input.cvKey });
  if (existing) return { status: "exists" };

  const now = new Date();
  try {
    const result = await topics.insertOne({
      title: input.title,
      description: input.html,
      linkedTopics: [],
      subjectId: new ObjectId(subjectId),
      userId: uid,
      source: "cv",
      cvKey: input.cvKey,
      cvDescriptionHash: sha256Hex(input.html),
      createdAt: now,
      updatedAt: now,
    });
    return { status: "inserted", topicId: result.insertedId.toString() };
  } catch (err) {
    // Unique partial index on { userId, cvKey } (recommended in design.md).
    if ((err as { code?: number })?.code === 11000) return { status: "exists" };
    throw err;
  }
}

/** Inserts a batch and re-indexes the user's content once, if anything was added. */
export async function insertCvTopicsBatch(
  userId: string,
  subjectId: string,
  inputs: CvTopicInput[],
  dismissedKeys: string[] = []
): Promise<InsertResult[]> {
  const results: InsertResult[] = [];
  for (const input of inputs) {
    results.push(await insertCvTopic(userId, subjectId, input, dismissedKeys));
  }
  if (results.some((r) => r.status === "inserted")) scheduleUserContentReindex(userId);
  return results;
}

/**
 * Removes CV topics the user has not edited (description hash unchanged) and
 * the CV subject when it ends up empty. Adds no tombstones. Re-indexes once.
 */
export async function deleteUneditedCvTopics(
  userId: string
): Promise<{ removed: number; kept: number; subjectRemoved: boolean }> {
  const db = await getDb();
  const uid = new ObjectId(userId);
  const topics = db.collection("topics");

  const cvTopics = await listCvTopics(userId);
  // An appended interview-feedback section does not count as a user edit.
  const unedited = cvTopics.filter((t) => isCvTopicUnedited(t.description, t.descriptionHash));
  const ids = unedited.map((t) => new ObjectId(t.id));

  if (ids.length > 0) {
    await topics.updateMany({ userId: uid, linkedTopics: { $in: ids } }, { $pull: { linkedTopics: { $in: ids } } } as never);
    await topics.updateMany({ userId: uid, parentTopicId: { $in: ids } }, { $unset: { parentTopicId: "" } });
    await topics.deleteMany({ userId: uid, source: "cv", _id: { $in: ids } });
  }

  let subjectRemoved = false;
  const subjects = db.collection("subjects");
  const subject = await subjects.findOne({ userId: uid, source: "cv" });
  if (subject) {
    const remaining = await topics.countDocuments({ userId: uid, subjectId: subject._id });
    if (remaining === 0) {
      await subjects.deleteOne({ _id: subject._id, userId: uid });
      subjectRemoved = true;
    }
  }

  if (ids.length > 0) scheduleUserContentReindex(userId);
  return { removed: ids.length, kept: cvTopics.length - ids.length, subjectRemoved };
}
