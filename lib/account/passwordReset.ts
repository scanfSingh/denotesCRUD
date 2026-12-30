import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import type { Db, ObjectId } from "mongodb";
import { sha256Hex } from "@/lib/security/addressKey";
import { passwordAccepted } from "@/lib/security/passwordAttempts";
import { isLinkToken, redeemInvitesOnConfirm, VERIFICATION_FIELDS } from "./confirmation";
import { NOT_DELETING } from "./marker";

const LINK_MS = 60 * 60_000;

/** Stores the hash of a new reset link and returns its token. */
export async function createResetLink(db: Db, userId: ObjectId): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const now = new Date();
  await db.collection("passwordResets").insertOne({
    userId,
    tokenHash: sha256Hex(token),
    expiresAt: new Date(now.getTime() + LINK_MS),
    createdAt: now,
    used: false,
  });
  return token;
}

const openLink = (token: string) => ({ tokenHash: sha256Hex(token), used: false, expiresAt: { $gt: new Date() } });

/** True for an open link of an account that exists and is not being deleted. Reads only. */
export async function isResetLinkUsable(db: Db, token: unknown): Promise<boolean> {
  if (!isLinkToken(token)) return false;
  const link = await db.collection("passwordResets").findOne(openLink(token));
  if (!link) return false;
  return (await db.collection("users").findOne({ _id: link.userId, ...NOT_DELETING }, { projection: { _id: 1 } })) !== null;
}

/** Saves the password exactly as given. A link works once. False when the link cannot be used. */
export async function resetWithLink(db: Db, token: unknown, password: string, ip: string | null): Promise<boolean> {
  if (!isLinkToken(token) || !(await isResetLinkUsable(db, token))) return false;
  const hash = await bcrypt.hash(password, 10);

  const users = db.collection("users");
  const resets = db.collection("passwordResets");
  const now = new Date();
  const link = await resets.findOneAndUpdate(openLink(token), { $set: { used: true, usedAt: now } });
  if (!link) return false;

  // The link was emailed to the address, so using it also confirms an account that is waiting.
  const confirmed = await users.findOneAndUpdate(
    { _id: link.userId, emailVerified: { $ne: true }, ...NOT_DELETING },
    {
      $set: { password: hash, emailVerified: true, emailVerifiedAt: now, updatedAt: now },
      $unset: VERIFICATION_FIELDS,
    },
    { returnDocument: "after" }
  );
  const user =
    confirmed ??
    (await users.findOneAndUpdate(
      { _id: link.userId, ...NOT_DELETING },
      { $set: { password: hash } },
      { returnDocument: "after" }
    ));
  if (!user) return false;

  await resets.updateMany({ userId: user._id, used: false }, { $set: { used: true, usedAt: now } });
  if (confirmed) await redeemInvitesOnConfirm(db, confirmed);
  await passwordAccepted({ userId: String(user._id), address: user.email }, ip);
  return true;
}
