import { maskEmail } from "./maskEmail";

export type PublicUser = {
  _id: string;
  name: string;
  maskedEmail: string;
};

const EMAIL_SHAPED = /^[^\s@]+@[^\s@]+$/;

// Hard cap on stored/processed display names; keeps all masking work bounded.
export const MAX_NAME_LENGTH = 100;

export function clampName(name: string | null | undefined): string {
  if (typeof name !== "string") return "";
  return name.trim().slice(0, MAX_NAME_LENGTH).trim();
}

export function looksLikeEmail(s: string | null | undefined): boolean {
  return typeof s === "string" && EMAIL_SHAPED.test(s.trim());
}

// Masks email-shaped spans inside one whitespace-free token. Equivalent to
// replacing /[^\s@]+@[^\s@]+/g (overlapping chains such as "a@b@c" merge into
// one span) but done in a single linear pass.
function maskToken(token: string): string {
  const n = token.length;
  let out = "";
  let i = 0;
  while (i < n) {
    if (token[i] === "@") {
      out += "@";
      i++;
      continue;
    }
    const start = i;
    let end = i;
    while (end < n && token[end] !== "@") end++;
    let joined = false;
    // Extend while a single "@" is followed by another non-@ run.
    while (end + 1 < n && token[end] === "@" && token[end + 1] !== "@") {
      joined = true;
      end++;
      while (end < n && token[end] !== "@") end++;
    }
    const span = token.slice(start, end);
    out += joined ? maskEmail(span) : span;
    i = end;
  }
  return out;
}

export function maskEmailsInText(s: string | null | undefined): string {
  if (typeof s !== "string") return "";
  if (s.indexOf("@") === -1) return s;
  // Linear whitespace-token scan (the capturing split keeps the separators).
  return s
    .split(/(\s+)/)
    .map((token) => (token.indexOf("@") === -1 ? token : maskToken(token)))
    .join("");
}

export function sanitizeStoredName(name?: string | null): string {
  if (typeof name !== "string") return "";
  const trimmed = clampName(name);
  if (!trimmed) return "";
  return maskEmailsInText(trimmed);
}

export type UserLike = {
  name?: string | null;
  email?: string | null;
  [key: string]: unknown;
};

export function publicDisplayName(user: UserLike): string {
  const name = sanitizeStoredName(user?.name);
  if (name) return name;
  const masked = maskEmail(user?.email);
  return masked || "Unnamed user";
}

export function toPublicUser(
  doc: UserLike & { _id: { toString(): string } | string }
): PublicUser {
  return {
    _id: doc._id.toString(),
    name: publicDisplayName(doc),
    maskedEmail: maskEmail(doc.email),
  };
}
