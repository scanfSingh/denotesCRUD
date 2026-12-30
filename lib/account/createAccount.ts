import type { Db, Document, WithId } from "mongodb";
import { findByAddress, type AddressMatch } from "./findByAddress";

/** The only place that adds an account. Returns the existing match instead when `mayCreate` refuses. */
export async function createAccount(
  db: Db,
  email: string,
  fields: Document,
  mayCreate: (m: AddressMatch) => boolean
): Promise<{ created: WithId<Document> } | { created: null; match: AddressMatch }> {
  const match = await findByAddress(db, email);
  if (!mayCreate(match)) return { created: null, match };

  const account = { ...fields, email };
  try {
    const { insertedId } = await db.collection("users").insertOne(account);
    return { created: { ...account, _id: insertedId } };
  } catch (error) {
    if ((error as { code?: number } | null)?.code !== 11000) throw error;
    const stored = await findByAddress(db, email);
    if (!stored.user) throw new Error("Account not found after a duplicate key error");
    return { created: null, match: stored };
  }
}
