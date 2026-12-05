import { randomBytes } from "crypto";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567"; // base32, lowercase
const SUFFIX_LENGTH = 9;
const PREFIX_MAX = 24;

/** Lowercase ascii slug; diacritics folded, non-alphanumerics collapsed to "-". */
export function slugify(value: string): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, PREFIX_MAX)
    .replace(/-+$/g, "");
}

function randomSuffix(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

/** `<name-prefix>-<random base32 suffix>`; the suffix makes it unguessable. */
export function generateSlug(name: string): string {
  const prefix = slugify(name) || "candidate";
  return `${prefix}-${randomSuffix(SUFFIX_LENGTH)}`;
}
