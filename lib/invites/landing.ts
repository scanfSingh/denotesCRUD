import { ObjectId, type Db } from "mongodb";
import client from "@/lib/mongodb";
import { logError } from "@/lib/logger";
import { isDeleting } from "@/lib/account/marker";
import { featureFlags } from "@/lib/featureFlags";
import { publicDisplayName } from "@/lib/privacy/publicUser";
import { hashToken, isValidTokenFormat, safeEqualHex } from "./token";
import { LINK_USE_CAP, type InviteDoc } from "./types";

export type InviteLanding = { valid: true; inviterName: string } | { valid: false };

/** True when the invite exists, is live, unexpired and (for links) under its cap. */
export function isInviteUsable(doc: InviteDoc | null | undefined, tokenHash: string, now = new Date()): doc is InviteDoc {
  if (!doc || !safeEqualHex(doc.tokenHash, tokenHash)) return false;
  if (doc.status !== "pending" && doc.status !== "active") return false;
  if (doc.expiresAt.getTime() <= now.getTime()) return false;
  if (doc.type === "link" && (doc.uses ?? 0) >= (doc.cap ?? LINK_USE_CAP)) return false;
  return true;
}

/** Resolves a token to the inviter's public display name, or `{ valid: false }` for any unusable token. */
export async function getInviteLanding(token: string): Promise<InviteLanding> {
  try {
    if (!featureFlags.social.invites || !isValidTokenFormat(token)) return { valid: false };
    const tokenHash = hashToken(token);
    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const doc = (await db.collection("invites").findOne({ tokenHash })) as InviteDoc | null;
    if (!isInviteUsable(doc, tokenHash)) return { valid: false };
    const inviter = await db.collection("users").findOne({ _id: new ObjectId(String(doc.inviterId)) });
    if (!inviter || isDeleting(inviter)) return { valid: false };
    return { valid: true, inviterName: publicDisplayName(inviter) };
  } catch (error) {
    logError("lib/invites/landing", error, { operation: "landing" });
    return { valid: false };
  }
}

/**
 * Registration helper: returns the token's hash when it resolves to a usable invite, else null.
 * Never throws; the hash (not the raw token) is what gets saved on the user as `pendingInviteHash`.
 */
export async function resolveUsableInviteHash(db: Db, token: unknown): Promise<string | null> {
  try {
    if (!featureFlags.social.invites || !isValidTokenFormat(token)) return null;
    const tokenHash = hashToken(token);
    const doc = (await db.collection("invites").findOne({ tokenHash })) as InviteDoc | null;
    return isInviteUsable(doc, tokenHash) ? tokenHash : null;
  } catch {
    return null;
  }
}
