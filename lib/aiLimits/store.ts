import type { Collection, ObjectId } from "mongodb";
import client from "@/lib/mongodb";
import type { AiFeature } from "@/types/aiLimits";
import { logger } from "@/lib/logger";

const COLLECTION = "ai_usage";

export interface AiUsageDoc {
  _id?: ObjectId;
  userId: string;
  feature: AiFeature;
  /** UTC day, YYYY-MM-DD. */
  day: string;
  count: number;
  expiresAt: Date;
}

async function getCollection(): Promise<Collection<AiUsageDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<AiUsageDoc>(COLLECTION);
}

let indexesPromise: Promise<void> | null = null;

/** Creates the unique counter index and the TTL index once per process. */
export function ensureAiUsageIndexes(): Promise<void> {
  if (!indexesPromise) {
    indexesPromise = (async () => {
      const collection = await getCollection();
      await collection.createIndex({ userId: 1, feature: 1, day: 1 }, { unique: true });
      await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    })().catch((error) => {
      indexesPromise = null;
      throw error;
    });
  }
  return indexesPromise;
}

/** Test helper: forget the memoized index promise. */
export function resetAiUsageIndexesForTests(): void {
  indexesPromise = null;
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Atomically increments and returns the new count for the user/feature/day. */
export async function incrementUsage(
  userId: string,
  feature: AiFeature,
  day: string,
  resetsAt: Date
): Promise<number> {
  await ensureAiUsageIndexes();
  const collection = await getCollection();
  const run = () =>
    collection.findOneAndUpdate(
      { userId, feature, day },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date(resetsAt.getTime() + 2 * DAY_MS) },
      },
      { upsert: true, returnDocument: "after" }
    );

  let doc;
  try {
    doc = await run();
  } catch (error) {
    // Two first-time requests can race on the upsert; the loser retries once.
    if (!isDuplicateKey(error)) throw error;
    doc = await run();
  }
  if (!doc || typeof doc.count !== "number") {
    throw new Error("AI usage counter returned no document");
  }
  return doc.count;
}

/** Best-effort refund of one counted request (floored at 0). Never throws. */
export async function decrementUsage(
  userId: string,
  feature: AiFeature,
  day: string
): Promise<void> {
  try {
    const collection = await getCollection();
    await collection.updateOne({ userId, feature, day, count: { $gt: 0 } }, { $inc: { count: -1 } });
  } catch (error) {
    logger.warn("lib/aiLimits/store", "Could not refund AI usage", { feature, operation: "decrementUsage" }, error);
  }
}
