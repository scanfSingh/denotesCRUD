/**
 * Mongo access for announcements. Email addresses are only returned by `listRecipientPage` and must never be logged.
 */
import { ObjectId, type Db, type Filter } from "mongodb";
import client from "@/lib/mongodb";
import { NOT_DELETING } from "@/lib/account/marker";
import { ensureAppIndexes } from "@/lib/db/indexes";
import type {
  AdminAnnouncementRow,
  Announcement,
  AnnouncementEmailStatus,
  AnnouncementLabel,
  AnnouncementStatus,
} from "@/types/announcements";
import type { ValidAnnouncement } from "./validate";

export const PANEL_LIMIT = 20;

export interface AnnouncementDoc {
  _id: ObjectId;
  title: string;
  summary: string;
  link?: string;
  linkText?: string;
  label: AnnouncementLabel;
  status: AnnouncementStatus;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  publishedAt?: Date;
  unpublishedAt?: Date;
  email: {
    requested: boolean;
    status: AnnouncementEmailStatus;
    sentCount: number;
    targetCount: number;
    lastRunAt?: Date;
  };
}

interface SendLogDoc {
  announcementId: ObjectId;
  userId: ObjectId;
  status: "claimed" | "sent";
  claimedAt: Date;
  sentAt?: Date;
}

async function getDb(): Promise<Db> {
  const mongoClient = await client.connect();
  const db = mongoClient.db();
  await ensureAppIndexes(db);
  return db;
}

function announcements(db: Db) {
  return db.collection<AnnouncementDoc>("announcements");
}

function parseId(id: string): ObjectId | null {
  return ObjectId.isValid(id) && /^[0-9a-f]{24}$/i.test(id) ? new ObjectId(id) : null;
}

// ---------------------------------------------------------------- user side

export interface UserReadState {
  /** Unread cut-off: the stored timestamp, else account creation, else epoch. */
  lastReadAt: Date;
  featureEmails: boolean;
}

export async function getUserReadState(userId: string): Promise<UserReadState> {
  const db = await getDb();
  const user = await db
    .collection("users")
    .findOne(
      { _id: new ObjectId(userId) },
      { projection: { announcementsLastReadAt: 1, featureEmails: 1, createdAt: 1 } }
    );
  const stored = user?.announcementsLastReadAt;
  const created = user?.createdAt;
  const lastReadAt =
    stored instanceof Date ? stored : created instanceof Date ? created : new Date(0);
  return { lastReadAt, featureEmails: user?.featureEmails !== false };
}

export async function listPublished(lastReadAt: Date, limit: number = PANEL_LIMIT): Promise<Announcement[]> {
  const db = await getDb();
  const docs = await announcements(db)
    .find({ status: "published" })
    .sort({ publishedAt: -1, _id: -1 })
    .limit(limit)
    .toArray();
  return docs.map((d) => {
    const publishedAt = d.publishedAt ?? d.createdAt;
    return {
      id: String(d._id),
      title: d.title,
      summary: d.summary,
      label: d.label,
      ...(d.link ? { link: d.link } : {}),
      ...(d.linkText ? { linkText: d.linkText } : {}),
      publishedAt: publishedAt.toISOString(),
      unread: publishedAt.getTime() > lastReadAt.getTime(),
    };
  });
}

export async function countUnread(lastReadAt: Date): Promise<number> {
  const db = await getDb();
  return announcements(db).countDocuments({ status: "published", publishedAt: { $gt: lastReadAt } });
}

export async function markRead(userId: string, at: Date = new Date()): Promise<void> {
  const db = await getDb();
  await db.collection("users").updateOne({ _id: new ObjectId(userId) }, { $set: { announcementsLastReadAt: at } });
}

export async function setFeatureEmailPref(userId: string, enabled: boolean): Promise<boolean> {
  const db = await getDb();
  const res = await db
    .collection("users")
    .updateOne({ _id: new ObjectId(userId) }, { $set: { featureEmails: enabled } });
  return res.matchedCount === 1;
}

// --------------------------------------------------------------- admin side

/** Verified email, has an address, has not opted out (absent = opted in) and is not being deleted. */
export const RECIPIENT_FILTER: Filter<Record<string, unknown>> = {
  email: { $type: "string", $ne: "" },
  emailVerified: { $exists: true, $nin: [null, false] },
  featureEmails: { $ne: false },
  ...NOT_DELETING,
};

export async function countRecipients(): Promise<number> {
  const db = await getDb();
  return db.collection("users").countDocuments(RECIPIENT_FILTER);
}

export async function countUsers(): Promise<number> {
  const db = await getDb();
  return db.collection("users").countDocuments({});
}

function toRow(d: AnnouncementDoc, readCount: number): AdminAnnouncementRow {
  return {
    id: String(d._id),
    title: d.title,
    summary: d.summary,
    label: d.label,
    ...(d.link ? { link: d.link } : {}),
    ...(d.linkText ? { linkText: d.linkText } : {}),
    status: d.status,
    createdAt: d.createdAt.toISOString(),
    ...(d.publishedAt ? { publishedAt: d.publishedAt.toISOString() } : {}),
    email: {
      requested: d.email?.requested === true,
      status: d.email?.status ?? "none",
      sentCount: d.email?.sentCount ?? 0,
      targetCount: d.email?.targetCount ?? 0,
    },
    readCount,
  };
}

export async function listAdminRows(limit = 100): Promise<AdminAnnouncementRow[]> {
  const db = await getDb();
  const docs = await announcements(db).find({}).sort({ createdAt: -1, _id: -1 }).limit(limit).toArray();
  return Promise.all(
    docs.map(async (d) => {
      const readCount = d.publishedAt
        ? await db.collection("users").countDocuments({ announcementsLastReadAt: { $gte: d.publishedAt } })
        : 0;
      return toRow(d, readCount);
    })
  );
}

export async function createDraft(
  value: ValidAnnouncement,
  createdBy: string,
  emailRequested: boolean
): Promise<string> {
  const db = await getDb();
  const now = new Date();
  const res = await announcements(db).insertOne({
    ...value,
    status: "draft",
    createdAt: now,
    updatedAt: now,
    createdBy,
    email: { requested: emailRequested, status: "none", sentCount: 0, targetCount: 0 },
  } as AnnouncementDoc);
  return String(res.insertedId);
}

export type PublishEmailPlan =
  | { status: "none" }
  | { status: "skipped_not_configured" | "skipped_flag_off" }
  | { status: "queued"; targetCount: number };

/**
 * Atomic draft/unpublished -> published. Returns false when the id is invalid, missing, or already published
 * (so a double click is a no-op). Keeps the original publishedAt on a republish.
 */
export async function publishById(id: string, plan: PublishEmailPlan, now: Date = new Date()): Promise<boolean> {
  const oid = parseId(id);
  if (!oid) return false;
  const db = await getDb();
  const col = announcements(db);
  const won = await col.findOneAndUpdate(
    { _id: oid, status: { $ne: "published" } },
    [
      {
        $set: {
          status: "published",
          publishedAt: { $ifNull: ["$publishedAt", now] },
          updatedAt: now,
        },
      },
      { $unset: "unpublishedAt" },
    ],
    { returnDocument: "after" }
  );
  if (!won) return false;
  // Only (re)arm email when nothing is in flight or finished; the send log protects against repeats.
  await col.updateOne(
    { _id: oid, "email.status": { $in: ["none", "cancelled", "skipped_flag_off", "skipped_not_configured"] } },
    {
      $set: {
        "email.requested": plan.status !== "none",
        "email.status": plan.status,
        "email.targetCount": plan.status === "queued" ? plan.targetCount : 0,
      },
    }
  );
  return true;
}

export async function unpublishById(id: string, now: Date = new Date()): Promise<boolean> {
  const oid = parseId(id);
  if (!oid) return false;
  const db = await getDb();
  const col = announcements(db);
  const res = await col.updateOne(
    { _id: oid, status: "published" },
    { $set: { status: "unpublished", unpublishedAt: now, updatedAt: now } }
  );
  if (res.matchedCount !== 1) return false;
  await col.updateOne(
    { _id: oid, "email.status": { $in: ["queued", "partial"] } },
    { $set: { "email.status": "cancelled" } }
  );
  return true;
}

export async function getAnnouncement(id: string): Promise<AnnouncementDoc | null> {
  const oid = parseId(id);
  if (!oid) return null;
  const db = await getDb();
  return announcements(db).findOne({ _id: oid });
}

/** Published announcements whose email still has recipients to go, oldest first. */
export async function listDrainable(onlyId?: string): Promise<AnnouncementDoc[]> {
  const db = await getDb();
  const filter: Filter<AnnouncementDoc> = {
    status: "published",
    "email.status": { $in: ["queued", "partial"] },
  };
  if (onlyId) {
    const oid = parseId(onlyId);
    if (!oid) return [];
    filter._id = oid;
  }
  return announcements(db).find(filter).sort({ publishedAt: 1, _id: 1 }).toArray();
}

export async function setEmailStatus(
  id: ObjectId,
  status: AnnouncementEmailStatus,
  extra: { sentCount?: number } = {}
): Promise<void> {
  const db = await getDb();
  await announcements(db).updateOne(
    { _id: id, "email.status": { $in: ["queued", "partial"] } },
    {
      $set: {
        "email.status": status,
        "email.lastRunAt": new Date(),
        ...(extra.sentCount !== undefined ? { "email.sentCount": extra.sentCount } : {}),
      },
    }
  );
}

export async function countSent(announcementId: ObjectId): Promise<number> {
  const db = await getDb();
  return db.collection<SendLogDoc>("announcementEmails").countDocuments({ announcementId, status: "sent" });
}

export interface RecipientRow {
  userId: string;
  email: string;
  name?: string;
}

/** One page of eligible recipients ordered by _id; pass the last returned userId as `afterId`. */
export async function listRecipientPage(
  afterId: string | null,
  pageSize: number
): Promise<{ rows: RecipientRow[]; exhausted: boolean }> {
  const db = await getDb();
  const filter: Filter<Record<string, unknown>> = { ...RECIPIENT_FILTER };
  if (afterId) filter._id = { $gt: new ObjectId(afterId) };
  const users = await db
    .collection("users")
    .find(filter, { projection: { email: 1, name: 1 } })
    .sort({ _id: 1 })
    .limit(pageSize)
    .toArray();
  return {
    rows: users.map((u) => ({
      userId: String(u._id),
      email: String(u.email),
      ...(typeof u.name === "string" && u.name ? { name: u.name } : {}),
    })),
    exhausted: users.length < pageSize,
  };
}

/** Subset of `userIds` that already have a send-log row for the announcement (claimed or sent). */
export async function listLoggedUserIds(announcementId: ObjectId, userIds: string[]): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const db = await getDb();
  const rows = await db
    .collection<SendLogDoc>("announcementEmails")
    .find({ announcementId, userId: { $in: userIds.map((u) => new ObjectId(u)) } }, { projection: { userId: 1 } })
    .toArray();
  return new Set(rows.map((r) => String(r.userId)));
}

/** True when this call created the claim (and so may send); false when one already exists. */
export async function claimSend(announcementId: ObjectId, userId: string): Promise<boolean> {
  const db = await getDb();
  try {
    await db
      .collection<SendLogDoc>("announcementEmails")
      .insertOne({ announcementId, userId: new ObjectId(userId), status: "claimed", claimedAt: new Date() });
    return true;
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return false;
    throw error;
  }
}

export async function markSent(announcementId: ObjectId, userId: string): Promise<void> {
  const db = await getDb();
  await db
    .collection<SendLogDoc>("announcementEmails")
    .updateOne({ announcementId, userId: new ObjectId(userId) }, { $set: { status: "sent", sentAt: new Date() } });
}

export async function releaseSend(announcementId: ObjectId, userId: string): Promise<void> {
  const db = await getDb();
  await db
    .collection<SendLogDoc>("announcementEmails")
    .deleteOne({ announcementId, userId: new ObjectId(userId), status: "claimed" });
}
