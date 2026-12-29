import { randomBytes } from "crypto";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567"; // base32, lowercase
const SUFFIX_LENGTH = 9;
const PREFIX_MAX = 24;
const SLUG_MAX = 80;
const SLUG_RE = /^([a-z0-9]+(?:-[a-z0-9]+)*)-[a-z2-7]{9}$/;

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

/** The slug without its final "-<9 character suffix>", or null when it has another shape. */
export function slugNamePart(slug: string): string | null {
  if (slug.length > SLUG_MAX) return null;
  return SLUG_RE.exec(slug)?.[1] ?? null;
}
