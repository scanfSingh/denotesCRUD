import crypto from "crypto";
import { getConfiguredAuthSecret } from "@/lib/security/authSecret";
import { INVITE_TTL_DAYS, PURGE_AFTER_DAYS } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** 32 random bytes as base64url is exactly 43 characters. */
export const INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

const MAX_EMAIL_LENGTH = 254;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function hasControlOrSpace(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c <= 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029) return true;
  }
  return false;
}

export function isValidTokenFormat(token: unknown): token is string {
  return typeof token === "string" && INVITE_TOKEN_RE.test(token);
}

/** Secret for invite HMACs. Deliberately never falls back to the dev fallback or any default. */
export function getInviteSecret(): string {
  const secret = process.env.INVITE_TOKEN_SECRET || getConfiguredAuthSecret();
  if (!secret) {
    throw new Error("Invite secret is not configured");
  }
  return secret;
}

export function generateEmailToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** Deterministic per (inviter, nonce) so the owner can re-copy the link; rotating the nonce rotates the token. */
export function generateLinkToken(inviterId: string, nonce: string): string {
  return crypto
    .createHmac("sha256", getInviteSecret())
    .update(`${inviterId}:${nonce}`)
    .digest("base64url");
}

export function generateNonce(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** Constant-time comparison of two hex strings; false on any length or format mismatch. */
export function safeEqualHex(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length || a.length === 0 || a.length % 2 !== 0) return false;
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** HMAC of the normalised address; the plaintext address is never stored. */
export function hmacEmail(email: string): string {
  return crypto
    .createHmac("sha256", getInviteSecret())
    .update(`invitee-email:${normalizeEmail(email)}`)
    .digest("hex");
}

/** Single address, at most 254 chars, no whitespace or control characters inside. */
export function isValidInviteEmail(input: unknown): boolean {
  if (typeof input !== "string") return false;
  const value = input.trim();
  if (!value || value.length > MAX_EMAIL_LENGTH) return false;
  if (hasControlOrSpace(value)) return false;
  if (/[,;<>"]/.test(value)) return false;
  return EMAIL_RE.test(value);
}

export function expiryFrom(now: Date): Date {
  return new Date(now.getTime() + INVITE_TTL_DAYS * DAY_MS);
}

export function purgeFrom(expiresAt: Date): Date {
  return new Date(expiresAt.getTime() + PURGE_AFTER_DAYS * DAY_MS);
}
