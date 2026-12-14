/**
 * Feature flags, persisted in MongoDB - the single source of truth for
 * every flag's live value.
 *
 * lib/featureFlags.ts defines env-var-driven "factory defaults" (used
 * to seed a brand-new deployment's doc, to fill in any flag a legacy
 * doc doesn't have yet, and as a fallback if the database is
 * unreachable). This module is what actually gets read on every
 * request: an admin's toggle in the dashboard writes here directly,
 * with no redeploy needed.
 *
 * Single document, single collection - this app doesn't have many
 * settings yet, so there's no need for a settings-per-key collection.
 *
 * Storage shape is nested (`{ ragChat: { enabled: true } }`), mirroring
 * the FeatureFlags type exactly - MongoDB's $set always treats dots in
 * a field path as nested traversal, so a flag path like
 * "ragChat.enabled" naturally lands as a nested document. That's
 * intentional here (unlike the old sparse-overrides model this file
 * used to hold), since `flags` is meant to be a full mirror of
 * FeatureFlags, not a delta.
 */
import type { Collection } from "mongodb";
import client from "@/lib/mongodb";
import { featureFlags, type FeatureFlags, getStaticFlag, mergeWithDefaults } from "@/lib/featureFlags";

const COLLECTION = "settings";
const DOC_ID = "featureFlags";

interface FeatureFlagsDoc {
  _id: string;
  flags: Partial<FeatureFlags>;
  updatedAt?: Date;
}

async function getCollection(): Promise<Collection<FeatureFlagsDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<FeatureFlagsDoc>(COLLECTION);
}

const TTL_MS = 30_000;
let cache: { value: FeatureFlags; expires: number } | null = null;
// Last known value, kept past expiry so a DB error can still serve it.
let lastKnown: FeatureFlags | null = null;

/**
 * Reads every flag's current value. Cached in memory for 30s per server
 * instance (writes through this module clear the cache on the writing
 * instance). Plain read; seeds the doc from the env-var defaults only
 * when it is missing. On a DB error returns the last known value, else
 * rethrows so getAllFeatureFlags() falls back to the static defaults.
 */
export async function getFeatureFlags(): Promise<FeatureFlags> {
  if (cache && cache.expires > Date.now()) return cache.value;
  try {
    const collection = await getCollection();
    let doc = await collection.findOne({ _id: DOC_ID });
    if (!doc) {
      doc = await collection.findOneAndUpdate(
        { _id: DOC_ID },
        { $setOnInsert: { _id: DOC_ID, flags: featureFlags, updatedAt: new Date() } },
        { upsert: true, returnDocument: "after" }
      );
    }
    const value = mergeWithDefaults(doc?.flags);
    cache = { value, expires: Date.now() + TTL_MS };
    lastKnown = value;
    return value;
  } catch (error) {
    if (lastKnown) return lastKnown;
    throw error;
  }
}

/** Writes one flag's value straight into the database. */
export async function setFeatureFlagValue(path: string, value: boolean): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: DOC_ID },
    { $set: { [`flags.${path}`]: value, updatedAt: new Date() } },
    { upsert: true }
  );
  cache = null;
}

/** Resets one flag back to its env-var "factory default" in the database. */
export async function resetFeatureFlagValue(path: string): Promise<void> {
  await setFeatureFlagValue(path, getStaticFlag(path));
}
