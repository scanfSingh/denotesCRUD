/**
 * Runs an account deletion. Every run starts from the first step and each step is harmless to repeat,
 * so a stopped run is finished by calling it again. Logs ids, step numbers, collections and counts only.
 */
import type { Collection, Document, ObjectId } from "mongodb";
import client from "@/lib/mongodb";
import { logger } from "@/lib/logger";
import { countOtherAdmins, isAdminUser } from "@/lib/admin/adminCount";
import { ragConfig } from "@/lib/rag/config";
import { resetVectorStore, userNamespace } from "@/lib/rag/vectorStore";
import { DATA_STEPS, runStep, stepContext, type StepContext } from "./dataMap";
import { isDeleting } from "./marker";

const SCOPE = "lib/account/deletion";
const BATCH = 20;
const DEFAULT_BUDGET_MS = 20_000;

/** A request that was already running can write until its time limit; the late sweep comes well after that. */
export const LATE_SWEEP_MS = 15 * 60_000;

/** "last-admin": the account stays open and nothing was removed. */
export type RunStatus = "done" | "pending" | "unfinished" | "last-admin";
type Clock = () => Date;

interface AccountDeletionDoc {
  /** The old user id. */
  _id: ObjectId;
  startedAt: Date;
  lastTriedAt: Date;
  /** Set once the user record is gone. */
  accountRemovedAt?: Date;
  /** The search index could not be cleaned. */
  outsidePending?: true;
}

function warn(message: string, userId: ObjectId, error: unknown, context: Record<string, unknown> = {}): void {
  // The name only: an error text can quote stored values.
  logger.warn(SCOPE, message, { userId: String(userId), reason: error instanceof Error ? error.name : "unknown", ...context });
}

/** Repeats the last-admin check once per deletion. The first run to decide does so for all runs. */
async function mayProceed(users: Collection, user: Document, at: Date): Promise<boolean> {
  if (user.deletionCheckedAt) return true;
  const last = isAdminUser(user) && (await countOtherAdmins(users, user._id)) === 0;
  const decided = await users.updateOne(
    { _id: user._id, deletingAt: { $exists: true }, deletionCheckedAt: { $exists: false } },
    last ? { $unset: { deletingAt: "" } } : { $set: { deletionCheckedAt: at } }
  );
  if (decided.matchedCount === 1) return !last;
  const current = await users.findOne({ _id: user._id });
  return current === null || isDeleting(current);
}

async function runAllSteps(context: StepContext): Promise<void> {
  for (let i = 0; i < DATA_STEPS.length; i++) {
    const step = DATA_STEPS[i];
    const at = { step: i + 1, collection: step.collection };
    try {
      const count = await runStep(step, context);
      if (count > 0) logger.info(SCOPE, "Deletion step done", { userId: context.sid, ...at, count });
    } catch (error) {
      warn("Deletion step failed", context.oid, error, at);
      throw error;
    }
  }
}

async function clearSearchIndex(sid: string): Promise<void> {
  if (!ragConfig.upstash.url || !ragConfig.upstash.token) return;
  await resetVectorStore(userNamespace(sid));
}

async function run(userId: ObjectId, now: Clock): Promise<RunStatus> {
  const db = (await client.connect()).db();
  const { oid, sid } = stepContext(db, userId, null); // refuses an id that is not complete
  const users = db.collection("users");
  const records = db.collection<AccountDeletionDoc>("accountDeletions");
  const startedAt = now();

  const [user, record] = await Promise.all([users.findOne({ _id: oid }), records.findOne({ _id: oid })]);
  if (!user && !record) return "done";
  // An account that is not marked is in use, whatever a record says.
  if (user && !isDeleting(user)) return "last-admin";
  if (user && !(await mayProceed(users, user, startedAt))) return "last-admin";

  await records.updateOne(
    { _id: oid },
    { $set: { lastTriedAt: startedAt }, $setOnInsert: { startedAt: user?.deletingAt ?? startedAt } },
    { upsert: true }
  );
  await runAllSteps(stepContext(db, oid, typeof user?.email === "string" ? user.email : null));
  await users.deleteOne({ _id: oid, deletingAt: { $exists: true } });
  await records.updateOne(
    { _id: oid, accountRemovedAt: { $exists: false } },
    { $set: { accountRemovedAt: now() } }
  );

  try {
    await clearSearchIndex(sid);
  } catch (error) {
    warn("Search index not cleaned", oid, error);
    await records.updateOne({ _id: oid }, { $set: { outsidePending: true } });
    return "pending";
  }

  const removedAt = record?.accountRemovedAt?.getTime();
  if (removedAt !== undefined && startedAt.getTime() - removedAt >= LATE_SWEEP_MS) {
    await records.deleteOne({ _id: oid });
  } else {
    await records.updateOne({ _id: oid }, { $unset: { outsidePending: "" } });
  }
  return "done";
}

/** Starts or resumes. Never throws. "done" also when there is nothing to do. */
export async function continueDeletion(userId: ObjectId, now: Clock = () => new Date()): Promise<RunStatus> {
  try {
    return await run(userId, now);
  } catch (error) {
    warn("Deletion not finished", userId, error);
    return "unfinished";
  }
}

/** For the daily job: unfinished deletions, retries of the search index, and the late sweep. Never throws. */
export async function runPendingDeletions({
  now = () => new Date(),
  budgetMs = DEFAULT_BUDGET_MS,
}: { now?: Clock; budgetMs?: number } = {}): Promise<void> {
  try {
    const started = now().getTime();
    const db = (await client.connect()).db();
    const marked = await db
      .collection("users")
      .find({ deletingAt: { $exists: true } }, { projection: { _id: 1 } })
      .sort({ deletingAt: 1 })
      .limit(BATCH)
      .toArray();
    const due = await db
      .collection<AccountDeletionDoc>("accountDeletions")
      .find({ $or: [{ accountRemovedAt: { $exists: false } }, { accountRemovedAt: { $lte: new Date(started - LATE_SWEEP_MS) } }] })
      .sort({ lastTriedAt: 1 })
      .limit(BATCH)
      .toArray();
    const ids = new Map([...marked, ...due].map((d) => [String(d._id), d._id as ObjectId]));
    for (const id of Array.from(ids.values())) {
      if (now().getTime() - started >= budgetMs) break;
      await continueDeletion(id, now);
    }
  } catch (error) {
    logger.warn(SCOPE, "Pending deletions could not be read", { reason: error instanceof Error ? error.name : "unknown" });
  }
}
