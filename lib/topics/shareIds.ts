const HEX_ID = /^[0-9a-f]{24}$/;

/** Trimmed, lowercased, unique (first-seen order) 24-hex ids; null if the input is not an array or any entry is not a valid id. */
export function normalizeShareIds(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const ids = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== "string") return null;
    const id = entry.trim().toLowerCase();
    if (!HEX_ID.test(id)) return null;
    ids.add(id);
  }
  return Array.from(ids);
}
