/** Locale date (or date and time) for a Date or ISO string; null when missing or invalid. */
export function formatTopicDate(
  value: Date | string | null | undefined,
  options: { time?: boolean } = {}
): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return options.time ? date.toLocaleString() : date.toLocaleDateString();
}
