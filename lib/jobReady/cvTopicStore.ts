/**
 * Direct Mongo access for CV-generated subjects and topics. These are
 * ordinary `subjects` / `topics` documents plus `source: "cv"`, a stable
 * `cvKey`, and `cvTitleHash` / `cvDescriptionHash` (sha256 of the generated
 * title and HTML, so a later edit is detectable). Everything is scoped by user id.
 */
import { ObjectId } from "mongodb";
import client from "@/lib/mongodb";
import { ensureAppIndexes } from "@/lib/db/indexes";
import { scheduleUserContentReindex } from "@/lib/rag/ingest";
import { collectSubtree, idForms } from "@/lib/topics/cascade";
import { canonicalTitle } from "@/lib/topics/fields";
import { CV_SUBJECT_TITLE } from "./config";
import { cvTopicEditReasons, type CvTopicDoc } from "./cvEdits";
import { sha256Hex } from "./cvPlanner";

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

  const title = canonicalTitle(input.title);
  if (!title) return { status: "skipped" };
  // Trimmed only: CV HTML is built from escaped text, so it is not sanitised here.
  const description = input.html.trim();

  const db = await getDb();
  const topics = db.collection("topics");
  const uid = new ObjectId(userId);

  const existing = await topics.findOne({ userId: uid, source: "cv", cvKey: input.cvKey });
  if (existing) return { status: "exists" };

  const now = new Date();
  try {
    const result = await topics.insertOne({
      title,
      description,
      linkedTopics: [],
      subjectId: new ObjectId(subjectId),
      userId: uid,
      source: "cv",
      cvKey: input.cvKey,
      cvTitleHash: sha256Hex(title),
      cvDescriptionHash: sha256Hex(description),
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

interface UneditedCvCleanupPlan {
  /** Unedited CV topics. */
  cvIds: string[];
  /** Everything under them that goes too; never a kept CV topic or its subtree. */
  descendantIds: string[];
  /** Kept CV topics whose direct parent is deleted. */
  detachIds: string[];
  /** Every edited CV topic. */
  keptIds: string[];
}

/** Read-only. Shared by the delete and the dialog counts so they cannot disagree. */
async function planUneditedCvCleanup(userId: string): Promise<UneditedCvCleanupPlan> {
  const db = await getDb();
  const uid = new ObjectId(userId);
  const cvTopics = await db.collection("topics").find({ userId: uid, source: "cv" }).toArray();
  // All of them: duplicate CV subjects are possible.
  const cvSubjects = await db
    .collection("subjects")
    .find({ userId: uid, source: "cv" }, { projection: { _id: 1 } })
    .toArray();
  const cvSubjectIds = new Set(cvSubjects.map((s) => String(s._id)));
  const cvIds: string[] = [];
  const keptIds = new Set<string>();
  for (const t of cvTopics) {
    if (cvTopicEditReasons(t as CvTopicDoc, cvSubjectIds).length === 0) cvIds.push(String(t._id));
    else keptIds.add(String(t._id));
  }
  if (cvIds.length === 0) return { cvIds, descendantIds: [], detachIds: [], keptIds: Array.from(keptIds) };

  const all = await db
    .collection("topics")
    .find({ userId: uid }, { projection: { parentTopicId: 1 } })
    .toArray();
  const findChildren = async (parentIds: string[]) => {
    const parents = new Set(parentIds);
    return all.filter((t) => parents.has(String(t.parentTopicId)) && !keptIds.has(String(t._id)));
  };

  const doomed = new Set<string>(cvIds);
  for (const id of cvIds) {
    for (const found of (await collectSubtree(findChildren, id)).ids) doomed.add(found);
  }
  const unedited = new Set(cvIds);
  return {
    cvIds,
    descendantIds: Array.from(doomed).filter((id) => !unedited.has(id)),
    detachIds: all
      .filter((t) => keptIds.has(String(t._id)) && doomed.has(String(t.parentTopicId)))
      .map((t) => String(t._id)),
    keptIds: Array.from(keptIds),
  };
}

/**
 * Removes CV topics the user has not edited (see `cvTopicEditReasons`) with
 * everything under them, and the CV subject when no topic references it.
 * Edited CV topics and their subtrees are preserved. Notes on the removed CV
 * topics are unattached; notes on their subtopics are deleted. Adds no
 * tombstones. Re-indexes once. `removed` and `kept` count CV topics only.
 */
export async function deleteUneditedCvTopics(
  userId: string
): Promise<{ removed: number; kept: number; subjectRemoved: boolean }> {
  const db = await getDb();
  const uid = new ObjectId(userId);
  const topics = db.collection("topics");

  const { cvIds, descendantIds, detachIds, keptIds } = await planUneditedCvCleanup(userId);

  if (cvIds.length > 0) {
    const objectIds = [...cvIds, ...descendantIds].map((id) => new ObjectId(id));
    const notes = db.collection("notes");
    // Dependents first, so a failed run can be repeated.
    // A kept topic may lose its only links below. Marked first, so they still
    // count as an edit on a later run.
    if (keptIds.length > 0) {
      await topics.updateMany(
        { userId: uid, _id: { $in: keptIds.map((id) => new ObjectId(id)) }, linkedTopics: { $in: objectIds } } as never,
        { $set: { cvEdited: true } }
      );
    }
    await topics.updateMany({ userId: uid, linkedTopics: { $in: objectIds } }, { $pull: { linkedTopics: { $in: objectIds } } } as never);
    await notes.updateMany({ userId: uid, topicId: { $in: idForms(cvIds) } }, { $set: { topicId: null } });
    if (descendantIds.length > 0) {
      await notes.deleteMany({ userId: uid, topicId: { $in: idForms(descendantIds) } });
    }
    await db
      .collection("sharedTopics")
      .updateMany({ sharedBy: uid, topicIds: { $in: objectIds } }, { $pull: { topicIds: { $in: objectIds } } } as never);
    if (detachIds.length > 0) {
      await topics.updateMany(
        { userId: uid, _id: { $in: detachIds.map((id) => new ObjectId(id)) } },
        // Marked so the lost parent still counts as an edit on a later run.
        { $unset: { parentTopicId: "" }, $set: { cvEdited: true } }
      );
    }
    await topics.deleteMany({ userId: uid, _id: { $in: objectIds } });
  }

  let subjectRemoved = false;
  const subjects = db.collection("subjects");
  const subject = await subjects.findOne({ userId: uid, source: "cv" });
  if (subject) {
    // `subjectId` is stored as an ObjectId or a string depending on who wrote it.
    const remaining = await topics.countDocuments({
      userId: uid,
      subjectId: { $in: idForms([subject._id.toString()]) },
    } as never);
    if (remaining === 0) {
      await subjects.deleteOne({ _id: subject._id, userId: uid });
      subjectRemoved = true;
    }
  }

  if (cvIds.length > 0) scheduleUserContentReindex(userId);
  return { removed: cvIds.length, kept: keptIds.length, subjectRemoved };
}

/** What `deleteUneditedCvTopics` would remove right now. Writes nothing. */
export async function countUneditedCvCleanup(
  userId: string
): Promise<{ topics: number; kept: number; subtopics: number; notes: number }> {
  const { cvIds, descendantIds, keptIds } = await planUneditedCvCleanup(userId);
  let notes = 0;
  if (descendantIds.length > 0) {
    const db = await getDb();
    notes = await db
      .collection("notes")
      .countDocuments({ userId: new ObjectId(userId), topicId: { $in: idForms(descendantIds) } } as never);
  }
  return { topics: cvIds.length, kept: keptIds.length, subtopics: descendantIds.length, notes };
}
