import { createHash } from "crypto";
import type { Collection, ObjectId } from "mongodb";
import client from "@/lib/mongodb";

const COLLECTION = "auth_rate_limits";

interface AuthRateLimitDoc {
  _id?: ObjectId;
  /** Hashed counter key; never contains a raw email or IP. */
  key: string;
  count: number;
  windowStart: Date;
  expiresAt: Date;
}

export interface AuthLimitResult {
  allowed: boolean;
  count: number;
}

/** sha256 hex of a normalised value, so raw emails/IPs are never stored. */
export function hashKey(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

async function getCollection(): Promise<Collection<AuthRateLimitDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<AuthRateLimitDoc>(COLLECTION);
}

let indexesPromise: Promise<void> | null = null;

function ensureIndexes(): Promise<void> {
  if (!indexesPromise) {
    indexesPromise = (async () => {
      const collection = await getCollection();
      await collection.createIndex({ key: 1 }, { unique: true });
      await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    })().catch((error) => {
      indexesPromise = null;
      throw error;
    });
  }
  return indexesPromise;
}

/** Test helper: forget the memoized index promise. */
export function resetAuthRateLimitForTests(): void {
  indexesPromise = null;
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}

/**
 * Fixed-window counter. Atomically increments `key` and reports whether the call is within `limit`
 * for the current `windowMs`. Fails closed: any store error resolves to `{ allowed: false }`.
 * `key` must already be hashed by the caller (see `hashKey`).
 */
export async function consumeAuthLimit(key: string, limit: number, windowMs: number): Promise<AuthLimitResult> {
  try {
    await ensureIndexes();
    const collection = await getCollection();
    const now = new Date();
    const windowStartCutoff = new Date(now.getTime() - windowMs);

    // Expired window: reset the counter in one atomic update.
    await collection.updateOne(
      { key, windowStart: { $lte: windowStartCutoff } },
      { $set: { count: 0, windowStart: now, expiresAt: new Date(now.getTime() + windowMs) } }
    );

    const run = () =>
      collection.findOneAndUpdate(
        { key },
        {
          $inc: { count: 1 },
          $setOnInsert: { windowStart: now, expiresAt: new Date(now.getTime() + windowMs) },
        },
        { upsert: true, returnDocument: "after" }
      );

    let doc;
    try {
      doc = await run();
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      doc = await run();
    }
    if (!doc || typeof doc.count !== "number") return { allowed: false, count: 0 };
    return { allowed: doc.count <= limit, count: doc.count };
  } catch {
    return { allowed: false, count: 0 };
  }
}
