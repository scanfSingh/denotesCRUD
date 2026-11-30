/** @jest-environment node */
import type { FeatureFlagRow } from "@/app/feature-flags-actions";
import {
  applyFlagChange,
  changedCount,
  describeDependencies,
  filterFlags,
  flagLabel,
  groupFlags,
  resetFlagRow,
} from "../flags";

const row = (path: string, envDefault: boolean, effective = envDefault): FeatureFlagRow => {
  const [category, key] = path.split(".");
  return { path, category, key, label: key, envDefault, effective, override: effective === envDefault ? null : effective };
};

const rows = [
  row("interview.enabled", false, true),
  row("interview.jobReadyVerdict", true),
  row("social.invites", true, false),
  row("navigation.home", true),
];

describe("flags helpers", () => {
  it("groups by category in first-seen order with headings", () => {
    const g = groupFlags(rows);
    expect(g.map((x) => x.label)).toEqual(["Interview", "Social", "Navigation"]);
    expect(g[0].rows).toHaveLength(2);
  });

  it("counts changed rows", () => {
    expect(changedCount(rows)).toBe(2);
  });

  it("filters by label, key path, group and changed-only", () => {
    expect(filterFlags(rows, { query: "mock", changedOnly: false }).map((r) => r.path)).toEqual(["interview.enabled"]);
    expect(filterFlags(rows, { query: "social.inv", changedOnly: false }).map((r) => r.path)).toEqual(["social.invites"]);
    expect(filterFlags(rows, { query: "navigation", changedOnly: false })).toHaveLength(1);
    expect(filterFlags(rows, { query: "", changedOnly: true }).map((r) => r.path)).toEqual(["interview.enabled", "social.invites"]);
    expect(filterFlags(rows, { query: "zzz", changedOnly: false })).toEqual([]);
  });

  it("applyFlagChange sets effective and clears override when back at default", () => {
    const on = applyFlagChange(rows, "navigation.home", false).find((r) => r.path === "navigation.home")!;
    expect(on).toMatchObject({ effective: false, override: false });
    const back = applyFlagChange(rows, "interview.enabled", false).find((r) => r.path === "interview.enabled")!;
    expect(back).toMatchObject({ effective: false, override: null });
    expect(rows[0].effective).toBe(true); // not mutated
  });

  it("resetFlagRow returns to the default", () => {
    expect(resetFlagRow(rows, "social.invites").find((r) => r.path === "social.invites")).toMatchObject({ effective: true, override: null });
  });

  it("flagLabel prefers the static plain label", () => {
    expect(flagLabel(rows[0])).toBe("Mock interviews");
    expect(flagLabel({ ...rows[0], path: "unknown.thing", label: "Thing" })).toBe("Thing");
  });

  it("describeDependencies reports needs, currently-off hints and env needs", () => {
    const withOff = [row("interview.enabled", true, false), row("interview.progressTracking", true), row("interview.jobReadyVerdict", true)];
    expect(describeDependencies("interview.jobReadyVerdict", withOff)).toEqual([
      "Needs: Mock interviews (currently off), Progress tracking",
    ]);
    expect(describeDependencies("ragChat.enabled", [])[0]).toMatch(/^Needs UPSTASH_VECTOR_REST_URL/);
  });

  it("describeDependencies is empty for unmapped flags", () => {
    expect(describeDependencies("future.flag", rows)).toEqual([]);
  });
});
