/**
 * Every collection with data about a user, and what account deletion does with it.
 * The reasons are in specs/changes/privacy-and-deletion/design.md, "Data inventory".
 * A new collection fails the guard test until it is listed here. When a new field holds
 * personal data in a record that is kept, add it to the update of that record.
 */
import { ObjectId, type Db, type Document } from "mongodb";
import { hmacEmail } from "@/lib/invites/token";
import { NOT_DELETING } from "./marker";

export interface StepContext {
  db: Db;
  /** The user id as an ObjectId and as the session string. The two never match each other in a query. */
  oid: ObjectId;
  sid: string;
  /** Null once the user record is gone. */
  email: string | null;
}
/** Null skips the step. */
type StepFilter = (c: StepContext) => Document | null | Promise<Document | null>;

export type DataStep =
  | { collection: string; action: "delete"; filter: StepFilter }
  | { collection: string; action: "update"; filter: StepFilter; update: Document | ((c: StepContext) => Document) };

const HEX_ID = /^[0-9a-f]{24}$/;
const EMAIL_HASH = /^[0-9a-f]{64}$/;
const ADDRESS_REMOVED = "Address removed";

/** Throws for anything that is not a complete user id. */
export function stepContext(db: Db, userId: ObjectId, email: string | null): StepContext {
  const sid = userId ? String(userId) : "";
  if (!HEX_ID.test(sid)) throw new Error("Account deletion needs a valid user id");
  return { db, oid: new ObjectId(sid), sid, email: email || null };
}

const deleteBy = (collection: string, filter: StepFilter): DataStep => ({ collection, action: "delete", filter });
const ownedBy = (field: string) => (collection: string) => deleteBy(collection, ({ oid }) => ({ [field]: oid }));
const byUserId = ownedBy("userId");
const byId = ownedBy("_id");
const byUserIdString = (collection: string) => deleteBy(collection, ({ sid }) => ({ userId: sid }));

/** Tasks the user created; older records have no `createdBy`. */
export const createdTasksFilter = (oid: ObjectId): Document => ({
  $or: [{ createdBy: oid }, { createdBy: null, userId: oid }],
});

/** Invites others addressed to the user that nobody accepted. Skipped while another open account has the address. */
async function addressedInvites({ db, oid, email }: StepContext, extra: Document = {}): Promise<Document | null> {
  if (!email) return null;
  let inviteeEmailHash: string;
  try {
    inviteeEmailHash = hmacEmail(email);
  } catch {
    return null; // No secret, so no invite was ever stored.
  }
  const sameAddress = { $regex: `^${email.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" };
  if (await db.collection("users").findOne({ _id: { $ne: oid }, email: sameAddress, ...NOT_DELETING })) return null;
  return { type: "email", inviteeEmailHash, acceptedBy: { $exists: false }, ...extra };
}

/** Items of old families whose only member is the user. */
async function soleFamilyItems({ db, oid }: StepContext): Promise<Document | null> {
  const families = await db.collection("families").find({ members: [oid] }).toArray();
  if (families.length === 0) return null;
  return { familyId: { $in: families.map((f) => f._id) }, userId: { $in: [null, oid] } };
}

/** Run in this order: first what others can see. */
export const DATA_STEPS: DataStep[] = [
  byUserId("reportCards"),
  ownedBy("inviterId")("invites"),
  ownedBy("sharedBy")("sharedTopics"),
  ownedBy("sharedWith")("sharedTopics"),
  deleteBy("friendRequests", ({ oid }) => ({ $or: [{ from: oid }, { to: oid }] })),

  deleteBy("tasks", ({ oid }) => createdTasksFilter(oid)),
  {
    collection: "tasks",
    action: "update",
    filter: ({ oid }) => ({ assignedTo: oid }),
    update: { $unset: { assignedTo: "", assignedToName: "" } },
  },
  { collection: "tasks", action: "update", filter: ({ oid }) => ({ userId: oid }), update: { $unset: { userId: "" } } },

  {
    collection: "invites",
    action: "update",
    filter: ({ oid }) => ({ acceptedBy: oid }),
    update: { $unset: { acceptedBy: "", inviteeEmailHash: "" }, $set: { inviteeEmailMasked: ADDRESS_REMOVED } },
  },
  {
    collection: "invites",
    action: "update",
    filter: ({ oid }) => ({ redeemedBy: oid }),
    update: ({ oid }) => ({ $pull: { redeemedBy: oid } }),
  },
  {
    collection: "invites",
    action: "update",
    filter: (c) => addressedInvites(c, { status: "pending" }),
    update: { $set: { status: "revoked" } },
  },
  {
    collection: "invites",
    action: "update",
    filter: (c) => addressedInvites(c),
    update: { $unset: { inviteeEmailHash: "" }, $set: { inviteeEmailMasked: ADDRESS_REMOVED } },
  },

  byUserId("passwordResets"),
  byUserId("subjects"),
  byUserId("topics"),
  byUserId("notes"),
  byUserId("interviewSessions"),
  byUserId("interviewAnswerScores"),
  byId("interviewInsights"),
  byId("userResumes"),
  byId("jobReadyState"),
  deleteBy("jobMatches", ({ sid }) => ({ _id: sid })),
  byUserId("dailyPractice"),
  byId("dailyPracticeStreaks"),
  byUserId("dailyPracticeReminders"),
  byUserId("announcementEmails"),
  byUserIdString("rag_chat_sessions"),
  byUserIdString("analyticsEvents"),
  byUserIdString("ai_usage"),
  {
    collection: "announcements",
    action: "update",
    filter: ({ sid }) => ({ createdBy: sid }),
    update: { $set: { createdBy: "deleted" } },
  },

  // Collections of removed features: nothing writes them now, but older accounts can have records.
  byUserId("inventory"),
  deleteBy("inventory", soleFamilyItems),
  {
    collection: "inventory",
    action: "update",
    filter: ({ oid }) => ({ finishedBy: oid }),
    update: { $unset: { finishedBy: "" } },
  },
  deleteBy("families", ({ oid }) => ({ members: [oid] })),
  {
    collection: "families",
    action: "update",
    filter: ({ oid }) => ({ members: oid }),
    update: ({ oid }) => ({ $pull: { members: oid } }),
  },
  { collection: "families", action: "update", filter: ({ oid }) => ({ createdBy: oid }), update: { $unset: { createdBy: "" } } },
  ownedBy("authorId")("blogs"),
  ownedBy("authorId")("blogComments"),
];

/** Collections that deletion leaves alone, with the reason. */
export const KEPT: Record<string, string> = {
  auth_rate_limits: "records under one-way codes: counters expire within about an hour, known sources after 30 days",
  ai_spend: "totals per provider and month, nothing about a user",
  settings: "site settings; who saved them is not stored",
};

/** Handled by lib/account/deletion.ts itself. */
export const ENGINE = ["users", "accountDeletions"];

function namesUser(value: unknown, c: StepContext): boolean {
  if (value === c.sid) return true;
  if (Array.isArray(value)) return value.length === 1 && namesUser(value[0], c);
  return value instanceof ObjectId && value.equals(c.oid);
}

/** True when every record the filter can match is tied to this user. */
export function isScoped(filter: Document, c: StepContext): boolean {
  if (Array.isArray(filter.$or) && filter.$or.length > 0 && filter.$or.every((f: Document) => isScoped(f, c))) return true;
  return Object.entries(filter).some(([field, value]) => {
    if (field.startsWith("$")) return false;
    if (field === "inviteeEmailHash") return typeof value === "string" && EMAIL_HASH.test(value);
    if (field === "familyId") {
      const ids: unknown = value?.$in;
      return Array.isArray(ids) && ids.length > 0 && ids.every((id) => id instanceof ObjectId);
    }
    return namesUser(value, c);
  });
}

/** Runs one step and returns the number of records it changed. */
export async function runStep(step: DataStep, c: StepContext): Promise<number> {
  const filter = await step.filter(c);
  if (filter === null) return 0;
  if (!isScoped(filter, c)) throw new Error("Deletion step is not limited to the user");
  const collection = c.db.collection(step.collection);
  if (step.action === "delete") return (await collection.deleteMany(filter)).deletedCount;
  const update = typeof step.update === "function" ? step.update(c) : step.update;
  return (await collection.updateMany(filter, update)).modifiedCount;
}
