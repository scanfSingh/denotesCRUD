import { createHash } from "crypto";
import type { Collection, ObjectId } from "mongodb";
import client from "@/lib/mongodb";

const COLLECTION = "auth_rate_limits";

export interface AuthStoreDoc {
  /** Equal to `key` in documents written by `countAttempt`, `passwordAttempts.ts` and `createAccount.ts`. */
  _id: ObjectId | string;
  /** Hashed key; never contains a raw email or IP. */
  key: string;
  expiresAt: Date;
  /** Counters only. */
  count?: number;
  windowStart?: Date;
  /** Account reservations only (`lib/account/createAccount.ts`). */
  userId?: ObjectId;
}

export interface AuthLimitResult {
  allowed: boolean;
  count: number;
}

/** sha256 hex of a normalised value, so raw emails/IPs are never stored. */
export function hashKey(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

async function getCollection(): Promise<Collection<AuthStoreDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<AuthStoreDoc>(COLLECTION);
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

/** The shared store. Requests the indexes without waiting: documents keyed by `_id` do not depend on them. */
export async function getAuthStore(): Promise<Collection<AuthStoreDoc>> {
  void ensureIndexes().catch(() => {});
  return getCollection();
}

/** Test helper: forget the memoized index promise. */
export function resetAuthRateLimitForTests(): void {
  indexesPromise = null;
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}

/** Adds one use to the counter found by `filter` and returns the new count. Throws on any store error. */
async function increment(
  collection: Collection<AuthStoreDoc>,
  filter: { key: string } | { _id: string },
  windowMs: number,
  onInsert: { key?: string } = {}
): Promise<number> {
  const now = new Date();
  const window = { windowStart: now, expiresAt: new Date(now.getTime() + windowMs) };

  // Expired window: reset the counter in one atomic update.
  await collection.updateOne(
    { ...filter, windowStart: { $lte: new Date(now.getTime() - windowMs) } },
    { $set: { count: 0, ...window } }
  );

  const run = () =>
    collection.findOneAndUpdate(
      filter,
      { $inc: { count: 1 }, $setOnInsert: { ...onInsert, ...window } },
      { upsert: true, returnDocument: "after" }
    );

  let doc;
  try {
    doc = await run();
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    doc = await run();
  }
  if (!doc || typeof doc.count !== "number") throw new Error("The rate limit store returned no counter");
  return doc.count;
}

/**
 * Fixed-window counter. Atomically increments `key` and reports whether the call is within `limit`
 * for the current `windowMs`. Fails closed: any store error resolves to `{ allowed: false }`.
 * `key` must already be hashed by the caller (see `hashKey`).
 */
export async function consumeAuthLimit(key: string, limit: number, windowMs: number): Promise<AuthLimitResult> {
  try {
    await ensureIndexes();
    const count = await increment(await getCollection(), { key }, windowMs);
    return { allowed: count <= limit, count };
  } catch {
    return { allowed: false, count: 0 };
  }
}

/** Counts one use. True within the limit. Throws when the store cannot be used. */
export async function countAttempt(key: string, limit: number, windowMs: number): Promise<boolean> {
  return (await increment(await getAuthStore(), { _id: key }, windowMs, { key })) <= limit;
}
