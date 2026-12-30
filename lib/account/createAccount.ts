import { ObjectId, type Db, type Document, type WithId } from "mongodb";
import { logError } from "@/lib/logger";
import { addressKey } from "@/lib/security/addressKey";
import { getAuthStore } from "@/lib/security/authRateLimit";
import { findByAddress, type AddressMatch } from "./findByAddress";

const RESERVATION_MS = 15 * 60_000;

const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

/** The id for a new account with this address. Requests at the same moment get the same id. */
async function reserveId(key: string): Promise<ObjectId> {
  const store = await getAuthStore();
  const run = () =>
    store.findOneAndUpdate(
      { _id: key },
      {
        $set: { expiresAt: new Date(Date.now() + RESERVATION_MS) },
        $setOnInsert: { key, userId: new ObjectId() },
      },
      { upsert: true, returnDocument: "after" }
    );
  const reservation = await run().catch((error) => {
    if (!isDuplicateKey(error)) throw error;
    return run();
  });
  if (!reservation?.userId) throw new Error("The account id could not be reserved");
  return reservation.userId;
}

/** Best effort: a reservation that stays expires, and the next request finds the account anyway. */
async function release(key: string, userId: ObjectId): Promise<void> {
  try {
    const store = await getAuthStore();
    await store.deleteOne({ _id: key, userId });
  } catch (error) {
    logError("lib/account/createAccount", error, { operation: "release-reservation" });
  }
}

/**
 * The only place that adds an account. Returns the existing match instead when `mayCreate` refuses.
 *
 * Requests for one address insert the same reserved `_id`, so one of them succeeds. The lookup comes after
 * the reservation, and a reservation is released only once an account with exactly this address is visible.
 * Otherwise it stays until it expires, so the next try uses the same id.
 */
export async function createAccount(
  db: Db,
  email: string,
  fields: Document,
  mayCreate: (m: AddressMatch) => boolean
): Promise<{ created: WithId<Document> } | { created: null; match: AddressMatch }> {
  const key = `account-claim:${addressKey(email)}`;
  const _id = await reserveId(key);

  let match = await findByAddress(db, email);
  if (mayCreate(match)) {
    const account = { ...fields, _id, email };
    try {
      await db.collection("users").insertOne(account);
      await release(key, _id);
      return { created: account };
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      match = await findByAddress(db, email);
      if (!match.user) throw new Error("Account not found after a duplicate key error");
    }
  }
  if (match.exact) await release(key, _id);
  return { created: null, match };
}
