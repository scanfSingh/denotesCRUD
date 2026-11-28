import { computeTopicStats } from "@/lib/topics/stats";

const t = (id: string, extra = {}) => ({ _id: id, title: id, description: "", linkedTopics: [] as string[], ...extra });

describe("computeTopicStats", () => {
  it("returns zeros for empty input", () => {
    expect(computeTopicStats([], [])).toEqual({ subjects: 0, topics: 0, root: 0, linked: 0 });
  });

  it("counts subjects, topics, roots (orphans count as roots) and linked topics", () => {
    const topics = [
      t("a", { linkedTopics: ["b"] }),
      t("b", { parentTopicId: "a", linkedTopics: ["a"] }),
      t("c", { parentTopicId: "gone" }),
      t("d"),
    ];
    expect(computeTopicStats(topics, [{ _id: "s", title: "S", description: "" }])).toEqual({
      subjects: 1,
      topics: 4,
      root: 3,
      linked: 2,
    });
  });
});
