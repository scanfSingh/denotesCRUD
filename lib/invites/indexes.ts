import type { Db } from "mongodb";
import { logger } from "@/lib/logger";

let ensured: Promise<void> | null = null;

/** Best-effort, idempotent, memoised per process. Failures are logged by scope and swallowed. */
export function ensureInviteIndexes(db: Db): Promise<void> {
  if (ensured) return ensured;
  ensured = (async () => {
    try {
      const col = db.collection("invites");
      await col.createIndex({ tokenHash: 1 }, { unique: true });
      await col.createIndex(
        { inviterId: 1, inviteeEmailHash: 1 },
        {
          unique: true,
          partialFilterExpression: { type: "email", status: "pending" },
        }
      );
      await col.createIndex({ inviterId: 1, createdAt: -1 });
      await col.createIndex({ inviteeEmailHash: 1, status: 1 });
      await col.createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 });
    } catch {
      ensured = null;
      logger.warn("lib/invites/indexes", "Could not ensure invite indexes", { operation: "ensureIndexes" });
    }
  })();
  return ensured;
}

/** Test helper. */
export function __resetInviteIndexesForTests(): void {
  ensured = null;
}
