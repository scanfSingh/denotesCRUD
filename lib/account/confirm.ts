/** Checks before an account deletion starts: the typed word, the last admin, and the password or emailed code. */
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { ObjectId, type Collection, type Document } from "mongodb";
import client from "@/lib/mongodb";
import { countOtherAdmins, isAdminUser } from "@/lib/admin/adminCount";
import { isEmailConfigured, sendAccountDeletionCodeEmail } from "@/lib/email";
import { safeEqualHex } from "@/lib/invites/token";
import { logger } from "@/lib/logger";
import { consumeAuthLimit, hashKey } from "@/lib/security/authRateLimit";
import { getAuthSecret } from "@/lib/security/authSecret";
import { createdTasksFilter } from "./dataMap";
import { continueDeletion } from "./deletion";
import { isDeleting, NOT_DELETING } from "./marker";
import type { DeleteAccountResult, DeletionError, DeletionInfo, SendCodeResult } from "./types";

const SCOPE = "lib/account/confirm";
const WORD = "DELETE";
const CODE_TTL_MS = 15 * 60_000;
const CODE_TRIES = 5;
const PASSWORD_LIMIT = { max: 5, windowMs: 15 * 60_000 };
const SEND_LIMIT = { max: 3, windowMs: 60 * 60_000 };

type Clock = () => Date;

function warn(message: string, userId: string, error: unknown): void {
  // The name only: an error text can quote stored values.
  logger.warn(SCOPE, message, { userId, reason: error instanceof Error ? error.name : "unknown" });
}

async function openAccount(userId: string) {
  const _id = new ObjectId(String(userId)); // throws for an id that is not complete
  const db = (await client.connect()).db();
  const users = db.collection("users");
  return { _id, db, users, user: await users.findOne({ _id }) };
}

const hashCode = (sid: string, code: string): string =>
  crypto.createHmac("sha256", getAuthSecret()).update(`delete-code:v1:${sid}:${code}`).digest("hex");

const isLastAdmin = async (users: Collection, user: Document): Promise<boolean> =>
  isAdminUser(user) && (await countOtherAdmins(users, user._id)) === 0;

export async function getDeletionInfo(userId: string): Promise<DeletionInfo> {
  try {
    const { _id, db, users, user } = await openAccount(userId);
    if (!user || isDeleting(user)) return { status: "signed-out" };
    return {
      status: "ready",
      proof: user.password ? "password" : "code",
      email: user.email,
      emailAvailable: isEmailConfigured(),
      tasksAssignedToOthers: await db
        .collection("tasks")
        .countDocuments({ ...createdTasksFilter(_id), assignedTo: { $nin: [null, _id] } }),
      lastAdmin: await isLastAdmin(users, user),
    };
  } catch (error) {
    warn("Account could not be read", userId, error);
    return { status: "error" };
  }
}

/** Sends a code to the account's own address. It is stored, as a keyed hash, only after the email was accepted. */
export async function sendDeletionCode(userId: string, now: Clock = () => new Date()): Promise<SendCodeResult> {
  try {
    const { _id, users, user } = await openAccount(userId);
    if (!user || isDeleting(user)) return { status: "signed-out" };
    if (user.password) return { status: "failed" }; // This account confirms with its password.
    if (!isEmailConfigured()) return { status: "not-configured" };
    const limit = await consumeAuthLimit(`account-delete:code:${hashKey(String(_id))}`, SEND_LIMIT.max, SEND_LIMIT.windowMs);
    if (!limit.allowed) return { status: "limited" };

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    const hash = hashCode(String(_id), code);
    if (!(await sendAccountDeletionCodeEmail(user.email, code))) return { status: "failed" };
    const deletionCode = { hash, expiresAt: new Date(now().getTime() + CODE_TTL_MS), attempts: 0 };
    const saved = await users.updateOne({ _id, ...NOT_DELETING }, { $set: { deletionCode } });
    return { status: saved.matchedCount === 1 ? "sent" : "signed-out" };
  } catch (error) {
    warn("Code could not be sent", userId, error);
    return { status: "failed" };
  }
}

function unusableCode(user: Document | null, at: Date): DeletionError {
  const stored = user?.deletionCode;
  if (!stored) return "code-none";
  return stored.expiresAt <= at ? "code-expired" : "code-tries";
}

async function checkPassword(user: Document, password: string): Promise<DeletionError | null> {
  const key = `account-delete:password:${hashKey(String(user._id))}`;
  if (!(await consumeAuthLimit(key, PASSWORD_LIMIT.max, PASSWORD_LIMIT.windowMs)).allowed) return "password-limited";
  return (await bcrypt.compare(password, user.password)) ? null : "password-wrong";
}

/** Counts the try before comparing, so tries at the same moment are all counted. */
async function checkCode(users: Collection, _id: ObjectId, code: string, at: Date): Promise<DeletionError | null> {
  const counted = await users.findOneAndUpdate(
    { _id, "deletionCode.expiresAt": { $gt: at }, "deletionCode.attempts": { $lt: CODE_TRIES } },
    { $inc: { "deletionCode.attempts": 1 } },
    { returnDocument: "after" }
  );
  if (!counted) return unusableCode(await users.findOne({ _id }), at);
  if (safeEqualHex(counted.deletionCode.hash, hashCode(String(_id), code))) return null;
  return counted.deletionCode.attempts >= CODE_TRIES ? "code-tries" : "code-wrong";
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const refused = (...errors: DeletionError[]): DeleteAccountResult => ({ status: "refused", errors });

async function finish(_id: ObjectId, now: Clock): Promise<DeleteAccountResult> {
  const status = await continueDeletion(_id, now);
  return status === "last-admin" ? refused("last-admin") : { status };
}

/** Checks everything, marks the account and runs the deletion. `input` comes from the browser. */
export async function confirmDeletion(
  userId: string,
  input: unknown,
  now: Clock = () => new Date()
): Promise<DeleteAccountResult> {
  try {
    const { _id, users, user } = await openAccount(userId);
    if (!user || isDeleting(user)) return await finish(_id, now);

    const fields = (input ?? {}) as Record<string, unknown>;
    const password = text(fields.password);
    const code = text(fields.code).trim();
    const errors: DeletionError[] = [];
    if (text(fields.word).trim() !== WORD) errors.push("word");
    if (user.password && !password) errors.push("password-empty");
    if (!user.password && !code) errors.push(user.deletionCode ? "code-empty" : "code-none");
    if (errors.length > 0) return refused(...errors);

    if (await isLastAdmin(users, user)) return refused("last-admin");
    const wrong = user.password ? await checkPassword(user, password) : await checkCode(users, _id, code, now());
    if (wrong) return refused(wrong);

    await users.updateOne({ _id, ...NOT_DELETING }, { $set: { deletingAt: now() }, $unset: { deletionCode: "" } });
    return await finish(_id, now);
  } catch (error) {
    warn("Deletion not started", userId, error);
    // The mark may have been stored although its reply was lost.
    const marked = await openAccount(userId).then(({ user }) => isDeleting(user), () => false);
    return marked ? { status: "unfinished" } : refused("failed");
  }
}
