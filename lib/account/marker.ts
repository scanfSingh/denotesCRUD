/**
 * The deletion mark on the user record (`deletingAt`). From the moment it is set the account is closed:
 * the session check, every sign-in path and everything others can see read it here.
 */
import { headers } from "next/headers";
import { ObjectId, type Db, type Document, type WithId } from "mongodb";
import client from "@/lib/mongodb";
import { logError } from "@/lib/logger";

const CHECK_TIMEOUT_MS = 3_000;

export const NOT_DELETING = { deletingAt: { $exists: false } };

export function isDeleting(user: Document | null | undefined): boolean {
  return Boolean(user?.deletingAt);
}

/** The answer of `check`, or true when the database fails or does not answer in time. */
async function trueUnlessKnown(operation: string, check: (db: Db) => Promise<boolean>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), CHECK_TIMEOUT_MS);
    });
    const answer = (async () => check((await client.connect()).db()))();
    return await Promise.race([answer, timeout]);
  } catch {
    logError("lib/account/marker", "Account check could not be made", { operation });
    return true;
  } finally {
    clearTimeout(timer);
  }
}

/** Keyed by the headers object, which Next keeps for the whole request. */
const checked = new WeakMap<object, { userId: string; active: Promise<boolean> }>();

/** False when the user is missing or marked. True when the database cannot answer. One read per request. */
export async function isSessionUserActive(userId: unknown): Promise<boolean> {
  if (typeof userId !== "string" || !/^[0-9a-f]{24}$/i.test(userId)) return false;
  let request: object | null = null;
  try {
    request = await headers();
  } catch {
    // Not in a request: read without keeping the answer.
  }
  const known = request && checked.get(request);
  if (known && known.userId === userId) return known.active;
  const active = trueUnlessKnown("session", async (db) => {
    const user = await db
      .collection("users")
      .findOne({ _id: new ObjectId(userId) }, { projection: { _id: 1, deletingAt: 1 } });
    return user !== null && !isDeleting(user);
  });
  if (request) checked.set(request, { userId, active });
  return active;
}

/** Marked account with this address in any letter case, or null. */
export async function findDeletingByEmail(db: Db, email: string): Promise<WithId<Document> | null> {
  const escaped = email.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return null;
  return db
    .collection("users")
    .findOne({ email: { $regex: `^${escaped}$`, $options: "i" }, deletingAt: { $exists: true } });
}

/** False when the address belongs to a marked account. True on a database error. */
export function mayNotify(to: string): Promise<boolean> {
  return trueUnlessKnown("notify", async (db) => (await findDeletingByEmail(db, to)) === null);
}
