const OBJECT_ID_HEX = /^[0-9a-f]{24}$/i;

/** null/undefined -> "". Otherwise String(value).trim(), lower-cased only when it is 24 hex characters. */
export function normalizeAssigneeId(value: unknown): string {
  if (value === null || value === undefined) return "";
  const id = String(value).trim();
  return OBJECT_ID_HEX.test(id) ? id.toLowerCase() : id;
}
