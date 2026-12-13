import * as flags from "@/lib/featureFlags";

describe("featureFlags", () => {
  it("loads without throwing", () => {
    expect(flags).toBeDefined();
  });

  it("defines interview.video as a boolean and lists it for the admin dashboard", () => {
    expect(typeof flags.featureFlags.interview.video).toBe("boolean");
    expect(flags.listToggleableFlags().map((f) => f.path)).toContain("interview.video");
  });

  it("defines interview.learningPlan (default on) and lists it for the admin dashboard", () => {
    expect(flags.featureFlags.interview.learningPlan).toBe(true);
    expect(flags.listToggleableFlags().map((f) => f.path)).toContain("interview.learningPlan");
  });

  it("mergeWithDefaults fills interview.video for legacy docs", () => {
    const merged = flags.mergeWithDefaults({ interview: { enabled: true } } as never);
    expect(typeof merged.interview.video).toBe("boolean");
    expect(flags.mergeWithDefaults({}).interview).toHaveProperty("video");
  });

  it("removes navigation.topicsView and keeps topics.viewPage toggleable", () => {
    expect(flags.featureFlags.navigation).not.toHaveProperty("topicsView");
    expect(typeof flags.featureFlags.topics.viewPage).toBe("boolean");
    const paths = flags.listToggleableFlags().map((f) => f.path);
    expect(paths).toContain("topics.viewPage");
    expect(paths).not.toContain("navigation.topicsView");
  });

  it("removes navigation.sharedTopics and keeps social.sharedTopics toggleable", () => {
    expect(flags.featureFlags.navigation).not.toHaveProperty("sharedTopics");
    expect(typeof flags.featureFlags.social.sharedTopics).toBe("boolean");
    const paths = flags.listToggleableFlags().map((f) => f.path);
    expect(paths).toContain("social.sharedTopics");
    expect(paths).not.toContain("navigation.sharedTopics");
  });

  it("no longer defines blog flags", () => {
    expect(flags.featureFlags).not.toHaveProperty("blog");
    expect(flags.featureFlags.navigation).not.toHaveProperty("blog");
  });

  it("defines dailyPractice.voice (default on) with flag metadata", () => {
    expect(flags.featureFlags.dailyPractice.voice).toBe(true);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { FLAG_META } = require("@/lib/admin/flagMeta");
    expect(FLAG_META["dailyPractice.voice"].needs).toEqual(["dailyPractice.enabled", "audioNotes.enabled"]);
  });
});
