import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import type { Db, Document, ObjectId, WithId } from "mongodb";
import { featureFlags } from "@/lib/featureFlags";
import { redeemEmailInvitesForUser, redeemPendingInviteHash } from "@/lib/invites/redeem";
import { logError } from "@/lib/logger";
import { sha256Hex } from "@/lib/security/addressKey";
import { passwordAccepted } from "@/lib/security/passwordAttempts";
import { isDeleting, NOT_DELETING } from "./marker";
import { signupPasswordError } from "./passwordRules";

const LINK_MS = 24 * 60 * 60_000;
const TOKEN = /^[0-9a-f]{64}$/;

/** The form of the token in an emailed link. */
export function isLinkToken(token: unknown): token is string {
  return typeof token === "string" && TOKEN.test(token);
}

/** For `$unset`. `verificationToken` is an earlier field, read until it expires. */
export const VERIFICATION_FIELDS = {
  verificationToken: "",
  verificationTokenHash: "",
  verificationTokenExpiry: "",
} as const;

export type LinkCheck = { status: "ready"; email: string } | { status: "invalid" } | { status: "deleting" };
export type ConfirmOutcome =
  | { status: "confirmed"; email: string }
  | { status: "password"; error: string }
  | { status: "invalid" }
  | { status: "deleting" };

export function newConfirmationLink(): {
  token: string;
  fields: { verificationTokenHash: string; verificationTokenExpiry: Date };
} {
  const token = randomBytes(32).toString("hex");
  return {
    token,
    fields: { verificationTokenHash: sha256Hex(token), verificationTokenExpiry: new Date(Date.now() + LINK_MS) },
  };
}

/**
 * Gives a waiting account a new link and ends the earlier one. Null when the account is no longer waiting.
 * `invite` comes from a new sign-up and takes the place of the stored one (null: none); without it, the stored one stays.
 */
export async function replaceConfirmationLink(
  db: Db,
  userId: ObjectId,
  invite?: { pendingInviteHash: string | null }
): Promise<string | null> {
  const { token, fields } = newConfirmationLink();
  const { matchedCount } = await db.collection("users").updateOne(
    { _id: userId, emailVerified: { $ne: true }, ...NOT_DELETING },
    {
      $set: { ...fields, ...(invite?.pendingInviteHash ? { pendingInviteHash: invite.pendingInviteHash } : {}) },
      $unset: { verificationToken: "", ...(invite && !invite.pendingInviteHash ? { pendingInviteHash: "" } : {}) },
    }
  );
  return matchedCount > 0 ? token : null;
}

function linkFilter(token: string) {
  return {
    $or: [{ verificationTokenHash: sha256Hex(token) }, { verificationToken: token }],
    verificationTokenExpiry: { $gt: new Date() },
    emailVerified: { $ne: true },
  };
}

/** The account a link belongs to. Reads only. */
async function findByLink(
  db: Db,
  token: unknown
): Promise<{ status: "ready"; token: string; user: WithId<Document> } | { status: "invalid" } | { status: "deleting" }> {
  if (!isLinkToken(token)) return { status: "invalid" };
  const users = db.collection("users");
  const user = await users.findOne(linkFilter(token));
  if (!user) return { status: "invalid" };
  if (isDeleting(user)) return { status: "deleting" };
  if (await users.findOne({ email: user.email, emailVerified: true })) return { status: "invalid" };
  return { status: "ready", token, user };
}

/** Says whether a link can be used. Changes nothing. */
export async function checkConfirmation(db: Db, token: unknown): Promise<LinkCheck> {
  const link = await findByLink(db, token);
  return link.status === "ready" ? { status: "ready", email: link.user.email } : link;
}

/** Confirms the address and saves the chosen password. A link confirms once. */
export async function confirmAccount(db: Db, token: unknown, password: unknown, ip: string | null): Promise<ConfirmOutcome> {
  const chosen = typeof password === "string" ? password : "";
  const error = signupPasswordError(chosen);
  if (error) return { status: "password", error };

  const link = await findByLink(db, token);
  if (link.status !== "ready") return link;

  const hash = await bcrypt.hash(chosen, 10);
  const now = new Date();
  const user = await db.collection("users").findOneAndUpdate(
    { _id: link.user._id, ...linkFilter(link.token), ...NOT_DELETING },
    {
      $set: { password: hash, emailVerified: true, emailVerifiedAt: now, updatedAt: now },
      $unset: VERIFICATION_FIELDS,
    },
    { returnDocument: "after" }
  );
  if (!user) return { status: "invalid" };

  await redeemInvitesOnConfirm(db, user);
  await passwordAccepted({ userId: String(user._id), address: user.email }, ip);
  return { status: "confirmed", email: user.email };
}

/** Redeems the invite given at sign-up and invites sent to this address. Never throws. */
export async function redeemInvitesOnConfirm(db: Db, user: WithId<Document>): Promise<void> {
  if (!featureFlags.social.invites) return;
  try {
    const userId = String(user._id);
    if (user.pendingInviteHash) {
      await redeemPendingInviteHash({ pendingInviteHash: user.pendingInviteHash, userId, userEmail: user.email, db });
      await db.collection("users").updateOne({ _id: user._id }, { $unset: { pendingInviteHash: "" } });
    }
    await redeemEmailInvitesForUser({ userId, email: user.email, db });
  } catch (error) {
    logError("lib/account/confirmation", error, { operation: "redeem-invite" });
  }
}
