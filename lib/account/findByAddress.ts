import type { Db, Document, WithId } from "mongodb";
import { foldAddress } from "@/lib/security/addressKey";
import { isDeleting } from "./marker";

export interface AddressMatch {
  user: WithId<Document> | null;
  /** The stored address is exactly the typed one. */
  exact: boolean;
  /** Several accounts differ from the typed address only in letter case, and none can be chosen. */
  ambiguous: boolean;
}

const isConfirmed = (user: Document) => user.emailVerified === true;

/** The account for a typed address: exactly this spelling, else the one that differs only in the case of A to Z. */
export async function findByAddress(db: Db, typed: string): Promise<AddressMatch> {
  const escaped = typed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rows = await db
    .collection("users")
    .find({ email: { $regex: `^${escaped}$`, $options: "i" } })
    .toArray();

  const same = rows.filter((user) => user.email === typed);
  if (same.length > 0) return { user: same.find(isConfirmed) ?? same[0], exact: true, ambiguous: false };

  // The database folds more characters than A to Z, so compare again here.
  const variants = rows.filter((user) => foldAddress(user.email) === foldAddress(typed));
  const confirmed = variants.filter(isConfirmed);
  const user =
    variants.find(isDeleting) ??
    (confirmed.length === 1 ? confirmed[0] : variants.length === 1 ? variants[0] : null);
  return { user, exact: false, ambiguous: !user && variants.length > 1 };
}
