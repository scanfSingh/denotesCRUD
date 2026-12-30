import { logger } from "@/lib/logger";
import { addressKey, sha256Hex } from "./addressKey";
import { countAttempt, getAuthStore } from "./authRateLimit";

/** `perSource` and `total` apply per window; an accepted password makes its source known for `knownMs`. */
export const PASSWORD_LIMITS = { perSource: 10, total: 100, windowMs: 15 * 60_000, knownMs: 30 * 24 * 60 * 60_000 };

export type PasswordCheck =
  | { kind: "signin"; address: string }
  | { kind: "profile"; userId: string; address: string };

const MAX_LOCAL_COUNTERS = 5_000;

/** Used only while the shared store is unavailable. Ordered by the end of the window, so the first entry ends first. */
const localCounters = new Map<string, { count: number; resetAt: number }>();

const sourceCode = (ip: string | null) => sha256Hex(ip ?? "unknown");
const signinSourceKey = (address: string, ip: string | null) => `pw:signin:source:${addressKey(address)}:${sourceCode(ip)}`;
const profileSourceKey = (userId: string, ip: string | null) => `pw:profile:source:${sha256Hex(userId)}:${sourceCode(ip)}`;
const knownKey = (address: string, ip: string) => `pw:known:${addressKey(address)}:${sourceCode(ip)}`;

function counterKeys(check: PasswordCheck, ip: string | null): { source: string; total: string } {
  return check.kind === "signin"
    ? { source: signinSourceKey(check.address, ip), total: `pw:signin:total:${addressKey(check.address)}` }
    : { source: profileSourceKey(check.userId, ip), total: `pw:profile:total:${sha256Hex(check.userId)}` };
}

// Only the error name: a message can contain connection details or keys.
function logStoreProblem(operation: string, error: unknown): void {
  logger.warn("lib/security/passwordAttempts", "Rate limit store unavailable", {
    operation,
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

async function isKnownSource(address: string, ip: string | null): Promise<boolean> {
  if (!ip) return false;
  const store = await getAuthStore();
  return (await store.findOne({ _id: knownKey(address, ip), expiresAt: { $gt: new Date() } })) !== null;
}

function countLocally(key: string, limit: number): boolean {
  const now = Date.now();
  let counter = localCounters.get(key);
  if (!counter || counter.resetAt <= now) {
    localCounters.delete(key);
    if (localCounters.size >= MAX_LOCAL_COUNTERS) localCounters.delete(localCounters.keys().next().value as string);
    counter = { count: 0, resetAt: now + PASSWORD_LIMITS.windowMs };
    localCounters.set(key, counter);
  }
  counter.count += 1;
  return counter.count <= limit;
}

/** Counts one password check and says whether it may go ahead. Call it before looking up or comparing. Never throws. */
export async function allowPasswordAttempt(check: PasswordCheck, ip: string | null): Promise<boolean> {
  const { source, total } = counterKeys(check, ip);
  const { perSource, total: totalLimit, windowMs } = PASSWORD_LIMITS;
  try {
    if (!(await countAttempt(source, perSource, windowMs))) return false;
    if (await isKnownSource(check.address, ip)) return true;
    return await countAttempt(total, totalLimit, windowMs);
  } catch (error) {
    logStoreProblem("count-attempt", error);
  }

  if (!countLocally(source, perSource)) return false;
  if (await isKnownSource(check.address, ip).catch(() => false)) return true;
  return countLocally(total, totalLimit);
}

/** After a correct or newly set password: clears this source's counters and makes the source known. Never throws. */
export async function passwordAccepted(who: { userId: string; address: string }, ip: string | null): Promise<void> {
  const counters = [signinSourceKey(who.address, ip), profileSourceKey(who.userId, ip)];
  counters.forEach((key) => localCounters.delete(key));
  try {
    const store = await getAuthStore();
    await store.deleteMany({ _id: { $in: counters } });
    if (!ip) return;
    const key = knownKey(who.address, ip);
    await store.updateOne(
      { _id: key },
      { $set: { expiresAt: new Date(Date.now() + PASSWORD_LIMITS.knownMs) }, $setOnInsert: { key } },
      { upsert: true }
    );
  } catch (error) {
    logStoreProblem("password-accepted", error);
  }
}

/** Test helper: forget the in-process counters. */
export function resetPasswordAttemptsForTests(): void {
  localCounters.clear();
}
