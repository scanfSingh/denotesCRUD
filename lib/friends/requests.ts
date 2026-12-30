import { ObjectId, type Db } from "mongodb";
import { isDeleting } from "@/lib/account/marker";
import { publicDisplayName } from "@/lib/privacy/publicUser";

export type FriendRelation = "accepted" | "pending_sent" | "pending_received";

export type CreateRequestCode =
  | "created"
  | "already_friends"
  | "pending_sent"
  | "pending_received"
  | "self"
  | "user_not_found";

export type CreateRequestResult = {
  code: CreateRequestCode;
  /** Present only for `created`, so callers can send the notification email. */
  fromUser?: Record<string, any>;
  toUser?: Record<string, any>;
};

/** Accepted or pending request in either direction between two users, from `fromId`'s point of view. */
export async function findRelation(db: Db, fromId: string, toId: string): Promise<FriendRelation | null> {
  const existing = await db.collection("friendRequests").findOne({
    $or: [
      { from: new ObjectId(fromId), to: new ObjectId(toId) },
      { from: new ObjectId(toId), to: new ObjectId(fromId) },
    ],
    status: { $in: ["pending", "accepted"] },
  });
  if (!existing) return null;
  if (existing.status === "accepted") return "accepted";
  return existing.from.toString() === fromId ? "pending_sent" : "pending_received";
}

/**
 * Shared rules for creating a pending friend request: refuses self, unknown users and any
 * accepted or pending relation in either direction. Does not send email or revalidate.
 */
export async function createPendingFriendRequest(
  db: Db,
  fromId: string,
  toId: string
): Promise<CreateRequestResult> {
  // ObjectId parsing ignores hex case, so compare and use canonical lowercase ids.
  fromId = fromId.toLowerCase();
  toId = toId.toLowerCase();
  if (fromId === toId) return { code: "self" };

  const usersCollection = db.collection("users");
  const [fromUser, toUser] = await Promise.all([
    usersCollection.findOne({ _id: new ObjectId(fromId) }),
    usersCollection.findOne({ _id: new ObjectId(toId) }),
  ]);
  if (!fromUser || !toUser || isDeleting(fromUser) || isDeleting(toUser)) return { code: "user_not_found" };

  const relation = await findRelation(db, fromId, toId);
  if (relation === "accepted") return { code: "already_friends" };
  if (relation === "pending_sent") return { code: "pending_sent" };
  if (relation === "pending_received") return { code: "pending_received" };

  await db.collection("friendRequests").insertOne({
    from: new ObjectId(fromId),
    fromName: publicDisplayName(fromUser),
    to: new ObjectId(toId),
    toName: publicDisplayName(toUser),
    status: "pending",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  return { code: "created", fromUser, toUser };
}
