// Pure helper that masks an email address so it is readable but not reversible.

export const PUBLIC_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "ymail.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "gmx.com",
  "zoho.com",
]);

// The visible-character decision uses the full local part (tag included) so
// that "jo+news@gmail.com" masks to "j***@..."; the tag itself is never shown.
function maskLocal(rawLocal: string): string {
  const plus = rawLocal.indexOf("+");
  const base = Array.from(plus === -1 ? rawLocal : rawLocal.slice(0, plus));
  const fullLength = Array.from(rawLocal).length;
  return fullLength >= 3 && base.length > 0 ? `${base[0]}***` : "***";
}

function maskDomain(domain: string): string {
  if (PUBLIC_EMAIL_DOMAINS.has(domain)) return domain;
  const [first, ...rest] = domain.split(".");
  const firstChars = Array.from(first);
  const maskedFirst = firstChars.length > 0 ? `${firstChars[0]}***` : "***";
  return [maskedFirst, ...rest].join(".");
}

export function maskEmail(email: string | null | undefined): string {
  if (typeof email !== "string") return "";
  const value = email.trim().toLowerCase();
  if (!value) return "";

  const at = value.lastIndexOf("@");
  if (at === -1) return "***";
  const rawLocal = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (!rawLocal || !domain || !domain.split(".").some((label) => label.length > 0)) {
    return "***";
  }

  return `${maskLocal(rawLocal)}@${maskDomain(domain)}`;
}
