import type { Db, Document, ObjectId, WithId } from "mongodb";
import { trackEvent } from "@/lib/analytics/events";
import { logError } from "@/lib/logger";
import { deleteReportCardForUser } from "@/lib/reportCard/store";
import { VERIFICATION_FIELDS } from "./confirmation";
import { createAccount } from "./createAccount";
import { findByAddress, type AddressMatch } from "./findByAddress";
import { isDeleting, NOT_DELETING } from "./marker";

export interface GoogleProfile {
  email: string;
  name?: string | null;
  image?: string | null;
  providerAccountId: string;
}

const MAX_ROUNDS = 3;

function googleFields(g: GoogleProfile) {
  return {
    name: g.name || g.email,
    image: g.image,
    provider: "google",
    providerId: g.providerAccountId,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  };
}

/** The new id, or null when `mayCreate` refused. */
async function createGoogleAccount(db: Db, g: GoogleProfile, mayCreate: (m: AddressMatch) => boolean): Promise<string | null> {
  const { created } = await createAccount(db, g.email, { ...googleFields(g), createdAt: new Date() }, mayCreate);
  if (!created) return null;
  const userId = created._id.toString();
  void trackEvent(userId, "signup");
  return userId;
}

/** Turns an account that waits for confirmation into a Google account. Null when it is no longer waiting. */
async function takeWaitingAccount(db: Db, g: GoogleProfile, user: WithId<Document>): Promise<string | null> {
  const users = db.collection("users");
  const stillWaiting = { _id: user._id, emailVerified: { $ne: true }, provider: null, ...NOT_DELETING };

  if (!user.password) {
    await db.collection("passwordResets").deleteMany({ userId: user._id });
    const { matchedCount } = await users.updateOne(stillWaiting, {
      $set: { ...googleFields(g), updatedAt: new Date() },
      $unset: { ...VERIFICATION_FIELDS, pendingInviteHash: "", password: "" },
    });
    return matchedCount > 0 ? user._id.toString() : null;
  }

  // A waiting account that has a password: a new account takes its place.
  const { deletedCount } = await users.deleteOne(stillWaiting);
  if (deletedCount === 0) return null;
  await db.collection("passwordResets").deleteMany({ userId: user._id });
  try {
    await deleteReportCardForUser(user._id);
  } catch (error) {
    logError("lib/account/googleAccount", error, { operation: "reportCard-cleanup" });
  }
  return createGoogleAccount(db, g, (m) => !m.exact);
}

/** Adds what Google knows to any other account. Null when it changed meanwhile, is gone or is being deleted. */
async function linkAccount(db: Db, g: GoogleProfile, user: WithId<Document>): Promise<string | null> {
  const users = db.collection("users");
  const { image, provider, providerId, emailVerified, emailVerifiedAt } = googleFields(g);
  const link = user.provider ? {} : { provider, providerId, image };
  const updatedAt = new Date();

  if (user.emailVerified !== true) {
    // Google confirms the address here, so a password is chosen later, through a reset link.
    await db.collection("passwordResets").deleteMany({ userId: user._id });
    const { matchedCount } = await users.updateOne(
      { _id: user._id, emailVerified: { $ne: true }, ...NOT_DELETING },
      {
        $set: { ...link, emailVerified, emailVerifiedAt, updatedAt },
        $unset: { ...VERIFICATION_FIELDS, pendingInviteHash: "", password: "" },
      }
    );
    return matchedCount > 0 ? user._id.toString() : null;
  }

  if (!user.provider) {
    const { matchedCount } = await users.updateOne({ _id: user._id, ...NOT_DELETING }, { $set: { ...link, updatedAt } });
    if (matchedCount === 0) return null;
  }
  return user._id.toString();
}

/** The account for a Google sign-in, created or updated. Starts again when another request changed it meanwhile. */
export async function resolveGoogleAccount(
  db: Db,
  g: GoogleProfile
): Promise<{ status: "ok"; userId: string } | { status: "deleting"; userId: ObjectId }> {
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const { user } = await findByAddress(db, g.email);
    if (user && isDeleting(user)) return { status: "deleting", userId: user._id };

    let userId: string | null;
    if (!user) userId = await createGoogleAccount(db, g, (m) => !m.user);
    else if (user.emailVerified !== true && user.provider == null) userId = await takeWaitingAccount(db, g, user);
    else userId = await linkAccount(db, g, user);
    if (userId) return { status: "ok", userId };
  }
  throw new Error("The account kept changing during sign-in");
}
