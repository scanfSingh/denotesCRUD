/** Pure rules that tie a report card link to the name format its owner chose. */
import { looksLikeEmail } from "@/lib/privacy/publicUser";
import { slugify, slugNamePart } from "./slug";
import { formatDisplayName } from "./snapshot";
import type { NameFormat } from "./types";

const RANK: Record<NameFormat, number> = { first: 0, "first-last-initial": 1, full: 2 };
const FORMATS: NameFormat[] = ["full", "first-last-initial", "first"];

/** The format a stored slug counts as; cards without the field count as "full". */
const storedFormat = (format?: NameFormat): NameFormat => format ?? "full";

export function narrowerFormat(a: NameFormat | undefined, b: NameFormat): NameFormat {
  const stored = storedFormat(a);
  return RANK[b] < RANK[stored] ? b : stored;
}

/**
 * True when the slug has more of the name in it than `displayName`, shown as `nameFormat`.
 * `cardName` is the name on the stored card, when it is not `displayName` itself.
 */
export function slugShowsMoreThan(a: {
  slug: string;
  slugNameFormat?: NameFormat;
  cardName?: string;
  displayName: string;
  nameFormat: NameFormat;
}): boolean {
  // Cards use the default name instead of an address, and so do their links.
  if (looksLikeEmail(a.cardName ?? a.displayName)) return true;
  if (RANK[a.nameFormat] >= RANK[storedFormat(a.slugNameFormat)]) return false;
  const part = slugNamePart(a.slug);
  if (part === null) return true;
  const allowed = slugify(a.displayName) || "candidate";
  return part !== "candidate" && !allowed.startsWith(part);
}

/** Formats, widest first, for which saving would change the link. */
export function linkChangesFor(
  card: { slug: string; slugNameFormat?: NameFormat; displayName?: string } | null,
  userName: string | null | undefined
): NameFormat[] {
  if (!card) return [];
  return FORMATS.filter((nameFormat) =>
    slugShowsMoreThan({
      slug: card.slug,
      slugNameFormat: card.slugNameFormat,
      cardName: card.displayName,
      displayName: formatDisplayName(userName, nameFormat),
      nameFormat,
    })
  );
}
