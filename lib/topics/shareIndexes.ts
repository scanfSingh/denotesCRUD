import type { Db } from "mongodb";
import { logger } from "@/lib/logger";

let ensured: Promise<void> | null = null;

/** Best-effort, memoised per process, never rejects; a failure resets the memo so a later call retries. */
export function ensureShareIndexes(db: Db): Promise<void> {
  if (ensured) return ensured;
  ensured = (async () => {
    try {
      // One record per pair. The build fails while duplicates exist (see scripts/merge-duplicate-share-records.js).
      await db.collection("sharedTopics").createIndex({ sharedBy: 1, sharedWith: 1 }, { unique: true });
    } catch {
      ensured = null;
      logger.warn("lib/topics/shareIndexes", "Could not ensure share index", { operation: "ensureShareIndexes" });
    }
  })();
  return ensured;
}

/** Test helper. */
export function __resetShareIndexesForTests(): void {
  ensured = null;
}
