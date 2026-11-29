import { ObjectId, type Db } from "mongodb";
import client from "@/lib/mongodb";
import { logger, logError } from "@/lib/logger";
import { createPendingFriendRequest, findRelation } from "@/lib/friends/requests";
import { hmacEmail, safeEqualHex } from "./token";
import { LINK_USE_CAP, type InviteDoc, type RedeemOutcome } from "./types";

const SCOPE = "lib/invites/redeem";
const SWEEP_LIMIT = 10;
const SHA256_HEX = /^[0-9a-f]{64}$/;

type RedeemArgs = {
  tokenHash: string;
  userId: string;
  /** Verified email of the redeeming user; required for email-bound invites. */
  userEmail?: string | null;
  db?: Db;
};

async function getDb(db?: Db): Promise<Db> {
  if (db) return db;
  const mongoClient = await client.connect();
  return mongoClient.db();
}

function safeEmailHash(email?: string | null): string | null {
  if (!email) return null;
  try {
    return hmacEmail(email);
  } catch {
    return null;
  }
}

function log(inviteId: string, outcome: string) {
  logger.info(SCOPE, "invite redeem", { inviteId, outcome });
}

async function undoClaim(db: Db, doc: InviteDoc, userId: string) {
  try {
    const col = db.collection("invites");
    if (doc.type === "email") {
      await col.updateOne(
        { _id: doc._id },
        { $set: { status: "pending" }, $unset: { acceptedBy: "", acceptedAt: "" } }
      );
    } else {
      await col.updateOne(
        { _id: doc._id },
        { $inc: { uses: -1 }, $pull: { redeemedBy: new ObjectId(userId) } } as any
      );
    }
  } catch {
    logger.warn(SCOPE, "claim rollback failed", { inviteId: String(doc._id) });
  }
}

/** Steps 3-7 of the design for an already-fetched, already-validated invite document. */
async function redeemDoc(db: Db, doc: InviteDoc, userId: string): Promise<RedeemOutcome> {
  const col = db.collection("invites");
  const inviteId = String(doc._id);
  const inviterId = String(doc.inviterId);
  const now = new Date();

  if (inviterId === userId) {
    log(inviteId, "self");
    return "self";
  }

  const uid = new ObjectId(userId);
  if (doc.type === "link" && (doc.redeemedBy ?? []).some((id) => String(id) === userId)) {
    log(inviteId, "already_redeemed");
    return "already_redeemed";
  }

  const relation = await findRelation(db, userId, inviterId);
  if (relation) {
    if (doc.type === "email") {
      await col.updateOne(
        { _id: doc._id, status: "pending" },
        { $set: { status: "accepted", acceptedBy: uid, acceptedAt: now } }
      );
    }
    const outcome = relation === "accepted" ? "already_friends" : "already_pending";
    log(inviteId, outcome);
    return outcome;
  }

  let claimed: { matchedCount: number };
  if (doc.type === "email") {
    claimed = await col.updateOne(
      { _id: doc._id, status: "pending", expiresAt: { $gt: now } },
      { $set: { status: "accepted", acceptedBy: uid, acceptedAt: now } }
    );
  } else {
    claimed = await col.updateOne(
      {
        _id: doc._id,
        status: "active",
        expiresAt: { $gt: now },
        uses: { $lt: doc.cap ?? LINK_USE_CAP },
        redeemedBy: { $ne: uid },
      },
      { $inc: { uses: 1 }, $addToSet: { redeemedBy: uid } } as any
    );
  }

  if (claimed.matchedCount === 0) {
    if (doc.type === "link") {
      const fresh = (await col.findOne({ _id: doc._id })) as InviteDoc | null;
      if (fresh?.redeemedBy?.some((id) => String(id) === userId)) {
        log(inviteId, "already_redeemed");
        return "already_redeemed";
      }
    }
    log(inviteId, "invalid");
    return "invalid";
  }

  try {
    const result = await createPendingFriendRequest(db, inviterId, userId);
    switch (result.code) {
      case "created":
        log(inviteId, "sent");
        return "sent";
      case "already_friends":
        log(inviteId, "already_friends");
        return "already_friends";
      case "pending_sent":
      case "pending_received":
        log(inviteId, "already_pending");
        return "already_pending";
      case "self":
        log(inviteId, "self");
        return "self";
      default:
        await undoClaim(db, doc, userId);
        log(inviteId, "invalid");
        return "invalid";
    }
  } catch (error) {
    await undoClaim(db, doc, userId);
    logError(SCOPE, error, { inviteId, operation: "create-request" });
    return "invalid";
  }
}

/**
 * Redeems one invite for a user. Runs with no session (the caller supplies the user id and
 * verified email). Every failure kind collapses to `invalid`.
 */
export async function redeemInvite(args: RedeemArgs): Promise<RedeemOutcome> {
  const { tokenHash, userId, userEmail } = args;
  try {
    if (typeof tokenHash !== "string" || !SHA256_HEX.test(tokenHash) || !ObjectId.isValid(userId)) {
      return "invalid";
    }
    const db = await getDb(args.db);
    const doc = (await db.collection("invites").findOne({ tokenHash })) as InviteDoc | null;
    if (!doc || !safeEqualHex(doc.tokenHash, tokenHash)) return "invalid";
    if (doc.status !== "pending" && doc.status !== "active") return "invalid";
    if (doc.expiresAt.getTime() <= Date.now()) return "invalid";

    if (doc.type === "email") {
      const mine = safeEmailHash(userEmail);
      if (!mine || !safeEqualHex(doc.inviteeEmailHash, mine)) return "invalid";
    }
    return await redeemDoc(db, doc, userId);
  } catch (error) {
    logError(SCOPE, error, { operation: "redeem" });
    return "invalid";
  }
}

/** Redeems the token hash saved on a user at signup (credentials flow), after email verification. */
export async function redeemPendingInviteHash(args: {
  pendingInviteHash?: string | null;
  userId: string;
  userEmail: string;
  db?: Db;
}): Promise<RedeemOutcome> {
  if (!args.pendingInviteHash) return "invalid";
  return redeemInvite({
    tokenHash: args.pendingInviteHash,
    userId: args.userId,
    userEmail: args.userEmail,
    db: args.db,
  });
}

/** Sweep: pending email invites addressed to this (verified) email, max 10. Inviter-agnostic by design. */
export async function redeemEmailInvitesForUser(args: {
  userId: string;
  email: string;
  db?: Db;
}): Promise<RedeemOutcome[]> {
  const outcomes: RedeemOutcome[] = [];
  try {
    const hash = safeEmailHash(args.email);
    if (!hash || !ObjectId.isValid(args.userId)) return outcomes;
    const db = await getDb(args.db);
    const docs = (await db
      .collection("invites")
      .find({
        inviteeEmailHash: hash,
        type: "email",
        status: "pending",
        expiresAt: { $gt: new Date() },
      })
      .limit(SWEEP_LIMIT)
      .toArray()) as unknown as InviteDoc[];
    for (const doc of docs) {
      try {
        outcomes.push(await redeemDoc(db, doc, args.userId));
      } catch (error) {
        logError(SCOPE, error, { inviteId: String(doc._id), operation: "sweep" });
      }
    }
  } catch (error) {
    logError(SCOPE, error, { operation: "sweep" });
  }
  return outcomes;
}
