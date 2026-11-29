import type { ObjectId } from "mongodb";

export const INVITE_TTL_DAYS = 14;
export const EMAIL_INVITE_DAILY_CAP = 10;
export const LINK_REGEN_DAILY_CAP = 5;
export const LINK_USE_CAP = 25;
export const PURGE_AFTER_DAYS = 30;
export const RATE_WINDOW_MS = 24 * 60 * 60 * 1000;

export type InviteType = "email" | "link";
export type InviteStatus = "pending" | "accepted" | "revoked" | "expired" | "active";

export type InviteDoc = {
  _id: ObjectId;
  inviterId: ObjectId;
  type: InviteType;
  tokenHash: string;
  status: InviteStatus;
  createdAt: Date;
  expiresAt: Date;
  purgeAt: Date;
  // email only
  inviteeEmailHash?: string;
  inviteeEmailMasked?: string;
  acceptedBy?: ObjectId;
  acceptedAt?: Date;
  // link only
  linkNonce?: string;
  uses?: number;
  cap?: number;
  redeemedBy?: ObjectId[];
  /** Set on links created by Regenerate; counted against the daily regeneration cap. */
  regenerated?: boolean;
};

/** Status shown to the inviter ("expired" is derived from expiresAt when still pending/active). */
export type InviteViewStatus = "pending" | "accepted" | "revoked" | "expired" | "active";

export type InviteView = {
  _id: string;
  type: InviteType;
  status: InviteViewStatus;
  maskedEmail?: string;
  createdAt: string;
  expiresAt: string;
  uses?: number;
  cap?: number;
};

export type RedeemOutcome =
  | "sent"
  | "already_friends"
  | "already_pending"
  | "self"
  | "already_redeemed"
  | "invalid";

export const INVALID_INVITE_MESSAGE = "This invite link isn't valid anymore";
