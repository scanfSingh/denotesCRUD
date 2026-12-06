import crypto from "crypto";
import { getConfiguredAuthSecret } from "@/lib/security/authSecret";

const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;

/** Purpose-scoped so a daily-practice unsubscribe token cannot be replayed against this route. */
function sign(secret: string, userId: string): Buffer {
  return crypto.createHmac("sha256", secret).update(`announce-unsub:v1:${userId}`).digest();
}

/** Returns null when no secret is configured (the sender then skips the run). */
export function signAnnouncementUnsubscribeToken(userId: string): string | null {
  const secret = getConfiguredAuthSecret();
  if (!secret || !OBJECT_ID_RE.test(userId)) return null;
  return `${Buffer.from(userId).toString("base64url")}.${sign(secret, userId).toString("base64url")}`;
}

/** Returns the user id for a valid token; null for anything else. Fails closed without a secret. */
export function verifyAnnouncementUnsubscribeToken(token: unknown): string | null {
  const secret = getConfiguredAuthSecret();
  if (!secret || typeof token !== "string" || token.length > 256) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  let userId: string;
  let provided: Buffer;
  try {
    userId = Buffer.from(parts[0], "base64url").toString("utf8");
    provided = Buffer.from(parts[1], "base64url");
  } catch {
    return null;
  }
  if (!OBJECT_ID_RE.test(userId)) return null;
  const expected = sign(secret, userId);
  if (provided.length !== expected.length) return null;
  return crypto.timingSafeEqual(provided, expected) ? userId : null;
}
