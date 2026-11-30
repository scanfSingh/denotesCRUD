/**
 * Admin-by-email configuration. Reads ADMIN_EMAIL lazily on every call so the
 * value can change between calls (tests, runtime env). There is no default
 * address: unset or malformed means nobody is an admin by email.
 */

/** Parsed ADMIN_EMAIL: comma list, trimmed, lowercased, "@" required, deduped. */
export function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAIL;
  if (typeof raw !== "string") return [];
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const email = part.trim().toLowerCase();
    if (email.includes("@") && !out.includes(email)) out.push(email);
  }
  return out;
}

/** True when the email (any case, surrounding whitespace ignored) is in the list. */
export function isAdminEmail(email: unknown): boolean {
  if (typeof email !== "string") return false;
  return getAdminEmails().includes(email.trim().toLowerCase());
}

/** Env admin: email matches ADMIN_EMAIL and the account email is verified (strict true). */
export function isEnvAdminUser(
  user: Record<string, unknown> | null | undefined
): boolean {
  if (!user) return false;
  return isAdminEmail(user.email) && user.emailVerified === true;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Anchored, escaped, case-insensitive regexes for a Mongo `$in`. Empty when no list. */
export function adminEmailQuery(): RegExp[] {
  return getAdminEmails().map((email) => new RegExp(`^${escapeRegExp(email)}$`, "i"));
}
