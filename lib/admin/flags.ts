import type { FeatureFlagRow } from "@/app/feature-flags-actions";
import { FLAG_GROUP_LABELS, FLAG_META } from "./flagMeta";

/** Pure helpers for the admin Feature flags section. */

export function groupLabel(category: string): string {
  return FLAG_GROUP_LABELS[category] ?? category;
}

/** Plain-language label for a flag (static map, falling back to the row label). */
export function flagLabel(row: FeatureFlagRow): string {
  return FLAG_META[row.path]?.label ?? row.label;
}

export interface FlagGroup {
  category: string;
  label: string;
  rows: FeatureFlagRow[];
}

/** Groups rows by category, keeping first-seen category order. */
export function groupFlags(rows: FeatureFlagRow[]): FlagGroup[] {
  const map = new Map<string, FlagGroup>();
  for (const row of rows) {
    let g = map.get(row.category);
    if (!g) {
      g = { category: row.category, label: groupLabel(row.category), rows: [] };
      map.set(row.category, g);
    }
    g.rows.push(row);
  }
  return Array.from(map.values());
}

export function changedCount(rows: FeatureFlagRow[]): number {
  return rows.filter((r) => r.override !== null).length;
}

export function filterFlags(
  rows: FeatureFlagRow[],
  { query, changedOnly }: { query: string; changedOnly: boolean }
): FeatureFlagRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    if (changedOnly && r.override === null) return false;
    if (!q) return true;
    return (
      flagLabel(r).toLowerCase().includes(q) ||
      r.label.toLowerCase().includes(q) ||
      r.path.toLowerCase().includes(q) ||
      groupLabel(r.category).toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q)
    );
  });
}

/** Sets a flag's live value; override is null when it equals the default. */
export function applyFlagChange(
  rows: FeatureFlagRow[],
  path: string,
  value: boolean
): FeatureFlagRow[] {
  return rows.map((r) =>
    r.path === path
      ? { ...r, effective: value, override: value === r.envDefault ? null : value }
      : r
  );
}

/** Puts a flag back to its default. */
export function resetFlagRow(rows: FeatureFlagRow[], path: string): FeatureFlagRow[] {
  return rows.map((r) =>
    r.path === path ? { ...r, effective: r.envDefault, override: null } : r
  );
}

/**
 * Dependency text for a flag, e.g. "Needs: Mock interviews (currently off)".
 * Empty array when the flag has no known dependencies.
 */
export function describeDependencies(path: string, rows: FeatureFlagRow[]): string[] {
  const meta = FLAG_META[path];
  if (!meta) return [];
  const lines: string[] = [];
  if (meta.needs && meta.needs.length > 0) {
    const names = meta.needs.map((p) => {
      const row = rows.find((r) => r.path === p);
      const name = row ? flagLabel(row) : FLAG_META[p]?.label ?? p;
      return row && !row.effective ? `${name} (currently off)` : name;
    });
    lines.push(`Needs: ${names.join(", ")}`);
  }
  if (meta.needsEnv) lines.push(`Needs ${meta.needsEnv}`);
  return lines;
}
