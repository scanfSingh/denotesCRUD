/**
 * Per-user "get job ready" state (collection `jobReadyState`, `_id` = userId):
 * prompt dismissal, upload rate-limit counters, the step-wise generation plan
 * and the tombstones of deleted CV topics. Every query is keyed by user id.
 */
import { ObjectId, type Collection } from "mongodb";
import client from "@/lib/mongodb";
import { DAILY_UPLOAD_CAP, LOCK_TTL_MS, MAX_TOMBSTONES, UPLOAD_COOLDOWN_MS } from "./config";
import type { CvPlanItem, GenerationDoc, GenerationStatus, JobReadyStateDoc } from "./types";

const COLLECTION = "jobReadyState";

async function getCollection(): Promise<Collection<JobReadyStateDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<JobReadyStateDoc>(COLLECTION);
}

export async function getState(userId: string): Promise<JobReadyStateDoc | null> {
  const collection = await getCollection();
  return collection.findOne({ _id: new ObjectId(userId) });
}

export async function setDismissed(userId: string, dismissed: boolean): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: new ObjectId(userId) },
    dismissed ? { $set: { cvPromptDismissedAt: new Date() } } : { $unset: { cvPromptDismissedAt: "" } },
    { upsert: true }
  );
}

export type UploadCheck =
  | { ok: true }
  | { ok: false; reason: "cooldown" | "daily_cap"; retryAfterSeconds?: number };

/** Checks the 30 s cooldown and the daily cap, and records the upload when allowed. */
export async function startUpload(userId: string, now: Date = new Date()): Promise<UploadCheck> {
  const collection = await getCollection();
  const _id = new ObjectId(userId);
  const doc = await collection.findOne({ _id });
  const uploads = doc?.uploads;

  if (uploads?.lastAt) {
    const elapsed = now.getTime() - new Date(uploads.lastAt).getTime();
    if (elapsed < UPLOAD_COOLDOWN_MS) {
      return { ok: false, reason: "cooldown", retryAfterSeconds: Math.ceil((UPLOAD_COOLDOWN_MS - elapsed) / 1000) };
    }
  }

  const dayKey = now.toISOString().slice(0, 10);
  const count = uploads?.dayKey === dayKey ? uploads.dayCount ?? 0 : 0;
  if (count >= DAILY_UPLOAD_CAP) return { ok: false, reason: "daily_cap" };

  await collection.updateOne(
    { _id },
    { $set: { uploads: { lastAt: now, dayKey, dayCount: count + 1 } } },
    { upsert: true }
  );
  return { ok: true };
}

/** Replaces the whole generation plan (used on upload and re-plan). Clears any lock. */
export async function savePlan(
  userId: string,
  plan: { status: GenerationStatus; resumeHash: string; subjectId?: string; items: CvPlanItem[] }
): Promise<void> {
  const collection = await getCollection();
  const generation: GenerationDoc = { ...plan, updatedAt: new Date() };
  await collection.updateOne({ _id: new ObjectId(userId) }, { $set: { generation } }, { upsert: true });
}

/** Updates items/status (and subject) without touching the lock. */
export async function updateGeneration(
  userId: string,
  patch: { status: GenerationStatus; items: CvPlanItem[]; subjectId?: string }
): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: new ObjectId(userId) },
    {
      $set: {
        "generation.status": patch.status,
        "generation.items": patch.items,
        "generation.updatedAt": new Date(),
        ...(patch.subjectId ? { "generation.subjectId": patch.subjectId } : {}),
      },
    }
  );
}

/** Takes the generation lock unless a fresh one exists. Returns whether it was acquired. */
export async function acquireLock(userId: string, now: Date = new Date()): Promise<boolean> {
  const collection = await getCollection();
  const stale = new Date(now.getTime() - LOCK_TTL_MS);
  const result = await collection.updateOne(
    {
      _id: new ObjectId(userId),
      generation: { $exists: true },
      $or: [
        { "generation.lockedAt": { $exists: false } },
        { "generation.lockedAt": { $lt: stale } },
      ],
    },
    { $set: { "generation.lockedAt": now } }
  );
  return result.matchedCount === 1;
}

export async function releaseLock(userId: string): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: new ObjectId(userId), generation: { $exists: true } },
    { $unset: { "generation.lockedAt": "" } }
  );
}

export async function clearGeneration(userId: string): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne({ _id: new ObjectId(userId) }, { $unset: { generation: "" } });
}

// --- Tombstones: cvKeys of CV topics the user deleted ---------------------

/**
 * Records a deleted CV topic's key (`$addToSet`, capped at MAX_TOMBSTONES).
 * Returns false when the cap is reached.
 */
export async function addDismissedCvKey(userId: string, cvKey: string): Promise<boolean> {
  const collection = await getCollection();
  try {
    await collection.updateOne(
      // Matches only while index MAX_TOMBSTONES-1 does not exist yet.
      { _id: new ObjectId(userId), [`dismissedCvKeys.${MAX_TOMBSTONES - 1}`]: { $exists: false } },
      { $addToSet: { dismissedCvKeys: cvKey } },
      { upsert: true }
    );
    return true;
  } catch (err) {
    // Upsert on a full array collides with the existing _id: cap reached.
    if ((err as { code?: number })?.code === 11000) return false;
    throw err;
  }
}

export async function getDismissedCvKeys(userId: string): Promise<string[]> {
  const doc = await getState(userId);
  return doc?.dismissedCvKeys ?? [];
}

/** Empties the user's tombstones. Returns how many were cleared. */
export async function clearDismissedCvKeys(userId: string): Promise<number> {
  const collection = await getCollection();
  const _id = new ObjectId(userId);
  const before = (await collection.findOne({ _id }))?.dismissedCvKeys?.length ?? 0;
  if (before > 0) {
    await collection.updateOne({ _id }, { $set: { dismissedCvKeys: [] } });
  }
  return before;
}

// --- Interview feedback append preference ---------------------------------

/** Absent = on. */
export async function getFeedbackAppendEnabled(userId: string): Promise<boolean> {
  const doc = await getState(userId);
  return doc?.interviewFeedbackAppend !== false;
}

export async function setFeedbackAppendEnabled(userId: string, enabled: boolean): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: new ObjectId(userId) },
    { $set: { interviewFeedbackAppend: enabled } },
    { upsert: true }
  );
}
