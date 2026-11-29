"use server";

import client from "@/lib/mongodb";
import { ObjectId, type Db } from "mongodb";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getCurrentUserId } from "@/app/actions";
import { featureFlags } from "@/lib/featureFlags";
import { logError } from "@/lib/logger";
import { maskEmail } from "@/lib/privacy/maskEmail";
import { publicDisplayName } from "@/lib/privacy/publicUser";
import { createPendingFriendRequest } from "@/lib/friends/requests";
import { isEmailConfigured, sendFriendRequestEmail, sendInviteEmail } from "@/lib/email";
import { ensureInviteIndexes } from "@/lib/invites/indexes";
import { INVITE_COOKIE, inviteCookieOptions } from "@/lib/invites/cookie";
import { isInviteUsable } from "@/lib/invites/landing";
import { redeemInvite } from "@/lib/invites/redeem";
import { toInviteView } from "@/lib/invites/toView";
import {
  expiryFrom,
  generateEmailToken,
  generateLinkToken,
  generateNonce,
  getInviteSecret,
  hashToken,
  hmacEmail,
  isValidInviteEmail,
  isValidTokenFormat,
  normalizeEmail,
  purgeFrom,
} from "@/lib/invites/token";
import {
  EMAIL_INVITE_DAILY_CAP,
  INVALID_INVITE_MESSAGE,
  LINK_REGEN_DAILY_CAP,
  LINK_USE_CAP,
  RATE_WINDOW_MS,
  type InviteDoc,
  type InviteView,
  type RedeemOutcome,
} from "@/lib/invites/types";

const DISABLED = { success: false as const, error: "Invites are disabled" };
const UNAUTHORIZED = { success: false as const, error: "Unauthorized" };
const GENERIC = { success: false as const, error: "Something went wrong" };
const SEND_FAILED = "We couldn't send the email. You can share your invite link instead.";

export type CreateEmailInviteResult =
  | { success: true; status: "sent" | "already_on_denotes_request_sent" | "already_friends" | "already_pending" }
  | { success: false; error: string };

export type InviteLinkResult =
  | { success: true; url: string; expiresAt: string; uses: number; cap: number }
  | { success: false; error: string };

function baseUrl(): string {
  return (process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
}

function windowStart(): Date {
  return new Date(Date.now() - RATE_WINDOW_MS);
}

async function getDb(): Promise<Db> {
  const mongoClient = await client.connect();
  const db = mongoClient.db();
  await ensureInviteIndexes(db);
  return db;
}

function linkResult(doc: InviteDoc, inviterId: string): InviteLinkResult {
  const token = generateLinkToken(inviterId, doc.linkNonce || "");
  return {
    success: true,
    url: `${baseUrl()}/invite/${token}`,
    expiresAt: doc.expiresAt.toISOString(),
    uses: doc.uses ?? 0,
    cap: doc.cap ?? LINK_USE_CAP,
  };
}

async function insertLink(db: Db, inviterId: string, regenerated: boolean): Promise<InviteDoc> {
  const now = new Date();
  const nonce = generateNonce();
  const token = generateLinkToken(inviterId, nonce);
  const expiresAt = expiryFrom(now);
  const doc = {
    inviterId: new ObjectId(inviterId),
    type: "link" as const,
    tokenHash: hashToken(token),
    status: "active" as const,
    createdAt: now,
    expiresAt,
    purgeAt: purgeFrom(expiresAt),
    linkNonce: nonce,
    uses: 0,
    cap: LINK_USE_CAP,
    redeemedBy: [] as ObjectId[],
    ...(regenerated ? { regenerated: true } : {}),
  };
  const res = await db.collection("invites").insertOne(doc);
  return { ...doc, _id: res.insertedId } as InviteDoc;
}

// CREATE EMAIL INVITE
export async function createEmailInvite(email: string): Promise<CreateEmailInviteResult> {
  if (!featureFlags.social.invites) return DISABLED;
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return UNAUTHORIZED;

    if (!isValidInviteEmail(email)) {
      return { success: false, error: "Enter a valid email address" };
    }
    const normalized = normalizeEmail(email);
    getInviteSecret(); // throws when invites are not configured

    const db = await getDb();
    const inviterObjectId = new ObjectId(userId);
    const invites = db.collection("invites");
    const users = db.collection("users");

    const inviter = await users.findOne({ _id: inviterObjectId });
    if (!inviter) return GENERIC;
    if (typeof inviter.email === "string" && normalizeEmail(inviter.email) === normalized) {
      return { success: false, error: "That's your own email address." };
    }

    const sentInWindow = await invites.countDocuments({
      inviterId: inviterObjectId,
      type: "email",
      createdAt: { $gte: windowStart() },
    });
    if (sentInWindow >= EMAIL_INVITE_DAILY_CAP) {
      return { success: false, error: "You've reached today's invite limit. Try again tomorrow." };
    }

    const emailHash = hmacEmail(normalized);

    // Existing user: no email invite, a normal friend request through the shared rules.
    const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const existing = await users.findOne({ email: { $regex: `^${escaped}$`, $options: "i" } });
    if (existing) {
      const result = await createPendingFriendRequest(db, userId, String(existing._id));
      if (result.code === "created") {
        const now = new Date();
        const expiresAt = expiryFrom(now);
        // Audit doc so this attempt counts toward the daily cap.
        await invites.insertOne({
          inviterId: inviterObjectId,
          type: "email",
          tokenHash: hashToken(generateEmailToken()),
          status: "accepted",
          createdAt: now,
          expiresAt,
          purgeAt: purgeFrom(expiresAt),
          inviteeEmailHash: emailHash,
          inviteeEmailMasked: maskEmail(normalized),
          acceptedBy: existing._id,
          acceptedAt: now,
        });
        sendFriendRequestEmail(
          existing.email,
          publicDisplayName(existing),
          publicDisplayName(result.fromUser ?? inviter)
        ).catch((error) => {
          logError("action/createEmailInvite", error, { userId: logUserId, operation: "sendEmail" });
        });
        revalidatePath("/friends");
        return { success: true, status: "already_on_denotes_request_sent" };
      }
      if (result.code === "already_friends") return { success: true, status: "already_friends" };
      if (result.code === "pending_sent" || result.code === "pending_received") {
        return { success: true, status: "already_pending" };
      }
      if (result.code === "self") {
        return { success: false, error: "That's your own email address." };
      }
      return GENERIC;
    }

    // Dedupe: one pending invite per (inviter, address).
    const now = new Date();
    const alreadyPending = await invites.findOne({
      inviterId: inviterObjectId,
      inviteeEmailHash: emailHash,
      type: "email",
      status: "pending",
    });
    if (alreadyPending) {
      if ((alreadyPending as unknown as InviteDoc).expiresAt.getTime() > now.getTime()) {
        return { success: false, error: "You've already invited this address." };
      }
      await invites.updateOne(
        { _id: alreadyPending._id, inviterId: inviterObjectId, status: "pending" },
        { $set: { status: "expired" } }
      );
    }

    const token = generateEmailToken();
    const expiresAt = expiryFrom(now);
    let inviteId: ObjectId;
    try {
      const res = await invites.insertOne({
        inviterId: inviterObjectId,
        type: "email",
        tokenHash: hashToken(token),
        status: "pending",
        createdAt: now,
        expiresAt,
        purgeAt: purgeFrom(expiresAt),
        inviteeEmailHash: emailHash,
        inviteeEmailMasked: maskEmail(normalized),
      });
      inviteId = res.insertedId;
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        return { success: false, error: "You've already invited this address." };
      }
      throw error;
    }

    let sent = false;
    if (isEmailConfigured()) {
      try {
        sent = await sendInviteEmail(normalized, publicDisplayName(inviter), `${baseUrl()}/invite/${token}`);
      } catch {
        sent = false;
      }
    }
    if (!sent) {
      await invites.deleteOne({ _id: inviteId, inviterId: inviterObjectId });
      return { success: false, error: SEND_FAILED };
    }

    revalidatePath("/friends");
    return { success: true, status: "sent" };
  } catch (error) {
    logError("action/createEmailInvite", error, { userId: logUserId });
    return GENERIC;
  }
}

// GET (or create) MY PERSONAL INVITE LINK
export async function getMyInviteLink(): Promise<InviteLinkResult> {
  if (!featureFlags.social.invites) return DISABLED;
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return UNAUTHORIZED;
    getInviteSecret();

    const db = await getDb();
    const invites = db.collection("invites");
    const inviterObjectId = new ObjectId(userId);
    const now = new Date();

    const active = (await invites.findOne({
      inviterId: inviterObjectId,
      type: "link",
      status: "active",
      expiresAt: { $gt: now },
    })) as InviteDoc | null;
    if (active) return linkResult(active, userId);

    await invites.updateMany(
      { inviterId: inviterObjectId, type: "link", status: "active", expiresAt: { $lte: now } },
      { $set: { status: "expired" } }
    );
    const created = await insertLink(db, userId, false);
    revalidatePath("/friends");
    return linkResult(created, userId);
  } catch (error) {
    logError("action/getMyInviteLink", error, { userId: logUserId });
    return GENERIC;
  }
}

// REGENERATE MY PERSONAL INVITE LINK (revokes the old one)
export async function regenerateInviteLink(): Promise<InviteLinkResult> {
  if (!featureFlags.social.invites) return DISABLED;
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return UNAUTHORIZED;
    getInviteSecret();

    const db = await getDb();
    const invites = db.collection("invites");
    const inviterObjectId = new ObjectId(userId);

    const regenerations = await invites.countDocuments({
      inviterId: inviterObjectId,
      type: "link",
      regenerated: true,
      createdAt: { $gte: windowStart() },
    });
    if (regenerations >= LINK_REGEN_DAILY_CAP) {
      return { success: false, error: "You've reached today's limit for new links. Try again tomorrow." };
    }

    await invites.updateMany(
      { inviterId: inviterObjectId, type: "link", status: "active" },
      { $set: { status: "revoked" } }
    );
    const created = await insertLink(db, userId, true);
    revalidatePath("/friends");
    return linkResult(created, userId);
  } catch (error) {
    logError("action/regenerateInviteLink", error, { userId: logUserId });
    return GENERIC;
  }
}

// LIST MY INVITES
export async function listMyInvites(): Promise<InviteView[]> {
  if (!featureFlags.social.invites) return [];
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return [];

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const docs = (await db
      .collection("invites")
      .find({ inviterId: new ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray()) as unknown as InviteDoc[];
    const now = new Date();
    return docs.map((doc) => toInviteView(doc, now));
  } catch (error) {
    logError("action/listMyInvites", error, { userId: logUserId });
    return [];
  }
}

// REVOKE AN INVITE (idempotent)
export async function revokeInvite(inviteId: string): Promise<{ success: true } | { success: false; error: string }> {
  if (!featureFlags.social.invites) return DISABLED;
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return UNAUTHORIZED;
    if (typeof inviteId !== "string" || !ObjectId.isValid(inviteId)) {
      return { success: false, error: "Invite not found" };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const invites = db.collection("invites");
    const inviterObjectId = new ObjectId(userId);
    const _id = new ObjectId(inviteId);

    const res = await invites.updateOne(
      { _id, inviterId: inviterObjectId, status: { $in: ["pending", "active"] } },
      { $set: { status: "revoked" } }
    );
    if (res.matchedCount === 0) {
      const own = await invites.findOne({ _id, inviterId: inviterObjectId });
      if (!own) return { success: false, error: "Invite not found" };
    }
    revalidatePath("/friends");
    return { success: true };
  } catch (error) {
    logError("action/revokeInvite", error, { userId: logUserId });
    return GENERIC;
  }
}

export type RedeemInviteActionResult =
  | { success: true; outcome: Exclude<RedeemOutcome, "invalid"> }
  | { success: false; error: string };

// REDEEM AN INVITE as the signed-in user (landing button, post-login)
export async function redeemInviteAction(token: string): Promise<RedeemInviteActionResult> {
  const invalid = { success: false as const, error: INVALID_INVITE_MESSAGE };
  if (!featureFlags.social.invites) return DISABLED;
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return UNAUTHORIZED;
    if (!isValidTokenFormat(token)) return invalid;

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const user = await db.collection("users").findOne({ _id: new ObjectId(userId) });
    if (!user) return invalid;

    const outcome = await redeemInvite({
      db,
      tokenHash: hashToken(token),
      userId,
      userEmail: user.emailVerified === false ? null : user.email,
    });
    if (outcome === "invalid") return invalid;
    revalidatePath("/friends");
    return { success: true, outcome };
  } catch (error) {
    logError("action/redeemInviteAction", error, { userId: logUserId });
    return invalid;
  }
}

// STASH an invite token in a short-lived cookie before Google OAuth (no session yet)
export async function stashInviteForOAuth(token: string): Promise<{ success: boolean }> {
  if (!featureFlags.social.invites) return { success: false };
  try {
    if (!isValidTokenFormat(token)) return { success: false };
    const tokenHash = hashToken(token);
    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const doc = (await db.collection("invites").findOne({ tokenHash })) as InviteDoc | null;
    if (!isInviteUsable(doc, tokenHash)) return { success: false };
    const store = await cookies();
    store.set(INVITE_COOKIE, token, inviteCookieOptions());
    return { success: true };
  } catch (error) {
    logError("action/stashInviteForOAuth", error, { operation: "stash" });
    return { success: false };
  }
}
