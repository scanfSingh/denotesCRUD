import { buildTopicMeta } from "@/lib/topics/meta";

const t = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  _id: id,
  title,
  description: "",
  linkedTopics: [] as string[],
  ...extra,
});
const subjects = [{ _id: "s1", title: "Math", description: "", color: "#111111" }];

describe("buildTopicMeta", () => {
  it("shows the subject for a root topic with nothing else", () => {
    const topics = [t("a", "A", { subjectId: "s1" })];
    expect(buildTopicMeta(topics[0], topics, subjects)).toBe("Math");
  });

  it("prefers the immediate parent over the subject", () => {
    const topics = [t("a", "Root A", { subjectId: "s1" }), t("b", "B", { parentTopicId: "a" })];
    expect(buildTopicMeta(topics[1], topics, subjects)).toBe("Root A");
  });

  it("adds link and sub-topic counts with singular and plural forms", () => {
    const topics = [
      t("a", "Root A", { subjectId: "s1", linkedTopics: ["c"] }),
      t("b", "B", { parentTopicId: "a" }),
      t("c", "C"),
    ];
    expect(buildTopicMeta(topics[0], topics, subjects)).toBe("Math · 1 link · 1 sub-topic");
    const many = [
      t("a", "A", { linkedTopics: ["b", "c"] }),
      t("b", "B", { parentTopicId: "a" }),
      t("c", "C", { parentTopicId: "a" }),
    ];
    expect(buildTopicMeta(many[0], many, [])).toBe("2 links · 2 sub-topics");
  });

  it("omits zero counts and is empty with no subject, parent or counts", () => {
    const topics = [t("a", "A")];
    expect(buildTopicMeta(topics[0], topics, subjects)).toBe("");
  });

  it("uses an inherited subject when the parent is missing", () => {
    const topics = [t("b", "B", { parentTopicId: "gone", subjectId: "s1" })];
    expect(buildTopicMeta(topics[0], topics, subjects)).toBe("Math");
  });
});
