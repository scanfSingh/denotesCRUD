/** @jest-environment node */
import { listToggleableFlags } from "@/lib/featureFlags";
import { FLAG_GROUP_LABELS, FLAG_META } from "../flagMeta";

const paths = new Set(listToggleableFlags().map((f) => f.path));
const categories = new Set(listToggleableFlags().map((f) => f.category));

describe("flagMeta integrity", () => {
  it("every FLAG_META key is a real toggleable flag path", () => {
    expect(Object.keys(FLAG_META).filter((k) => !paths.has(k))).toEqual([]);
  });

  it("every needs entry is a real toggleable flag path", () => {
    const bad = Object.entries(FLAG_META).flatMap(([k, m]) => (m.needs ?? []).filter((n) => !paths.has(n)).map((n) => `${k} -> ${n}`));
    expect(bad).toEqual([]);
  });

  it("a flag never needs itself", () => {
    expect(Object.entries(FLAG_META).filter(([k, m]) => m.needs?.includes(k))).toEqual([]);
  });

  it("every FLAG_GROUP_LABELS key is a toggleable category and every category has a label", () => {
    expect(Object.keys(FLAG_GROUP_LABELS).filter((k) => !categories.has(k))).toEqual([]);
    expect(Array.from(categories).filter((c) => !FLAG_GROUP_LABELS[c])).toEqual([]);
  });

  it("documents the known dependencies from lib/featureFlags.ts", () => {
    expect(FLAG_META["interview.jobReadyVerdict"].needs).toEqual(["interview.enabled", "interview.progressTracking"]);
    expect(FLAG_META["jobReady.interviewFeedback"].needs).toHaveLength(4);
    expect(FLAG_META["ragChat.enabled"].needsEnv).toMatch(/UPSTASH_VECTOR_REST_URL/);
    expect(FLAG_META["interview.enabled"].label).toBe("Mock interviews");
    expect(FLAG_META["social.invites"].label).toBe("Friend invites");
  });

  it("registers the growth flags, default on, with meta", () => {
    const entries = listToggleableFlags();
    for (const path of ["jobMatch.enabled", "analytics.enabled", "navigation.jobMatch"]) {
      expect(entries.find((f) => f.path === path)?.envDefault).toBe(true);
      expect(FLAG_META[path]).toBeDefined();
    }
    expect(FLAG_META["navigation.jobMatch"].needs).toEqual(["jobMatch.enabled"]);
  });
});
