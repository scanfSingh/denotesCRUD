import type { InviteDoc, InviteView } from "./types";

/** Whitelist mapper: never exposes hashes, nonces, ObjectIds or redeemer ids. */
export function toInviteView(doc: InviteDoc, now: Date = new Date()): InviteView {
  const live = doc.status === "pending" || doc.status === "active";
  const expired = live && doc.expiresAt.getTime() <= now.getTime();
  const view: InviteView = {
    _id: String(doc._id),
    type: doc.type,
    status: expired ? "expired" : doc.status,
    createdAt: doc.createdAt.toISOString(),
    expiresAt: doc.expiresAt.toISOString(),
  };
  if (doc.type === "email") {
    view.maskedEmail = doc.inviteeEmailMasked || "";
  } else {
    view.uses = doc.uses ?? 0;
    view.cap = doc.cap ?? 0;
  }
  return view;
}
