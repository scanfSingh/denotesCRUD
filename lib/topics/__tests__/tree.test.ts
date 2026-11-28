import type { Topic, Subject } from "@/app/actions";
import {
  buildTree,
  getTopicSubject,
  getBreadcrumb,
  getDescendantIds,
  filterTopics,
  countBySubject,
} from "@/lib/topics/tree";

const t = (id: string, title: string, extra: Partial<Topic> = {}): Topic => ({
  _id: id,
  title,
  description: "",
  linkedTopics: [],
  ...extra,
});

const topics: Topic[] = [
  t("a", "Zeta", { subjectId: "s1", description: "<p>Hello World</p>" }),
  t("b", "Beta", { parentTopicId: "a" }),
  t("c", "Gamma", { parentTopicId: "b" }),
  t("d", "Alpha", { subjectId: "s2" }),
  t("e", "Loose"),
  t("f", "Orphan", { parentTopicId: "missing" }),
];
const subjects: Subject[] = [
  { _id: "s1", title: "One", description: "" },
  { _id: "s2", title: "Two", description: "" },
];

describe("buildTree", () => {
  it("nests children and sorts siblings by title", () => {
    const tree = buildTree(topics);
    expect(tree.map((n) => n.title)).toEqual(["Alpha", "Loose", "Orphan", "Zeta"]);
    const zeta = tree.find((n) => n.title === "Zeta")!;
    expect(zeta.children!.map((n) => n.title)).toEqual(["Beta"]);
    expect(zeta.children![0].children!.map((n) => n.title)).toEqual(["Gamma"]);
  });

  it("treats a topic with a missing parent as a root", () => {
    expect(buildTree(topics).some((n) => n.title === "Orphan")).toBe(true);
  });

  it("does not mutate its input", () => {
    const copy = JSON.stringify(topics);
    buildTree(topics);
    expect(JSON.stringify(topics)).toBe(copy);
  });
});

describe("getTopicSubject", () => {
  it("returns the direct subject, the nearest inherited one, or undefined", () => {
    expect(getTopicSubject(topics[0], topics)).toBe("s1");
    expect(getTopicSubject(topics[2], topics)).toBe("s1"); // grandchild inherits
    expect(getTopicSubject(topics[4], topics)).toBeUndefined();
    expect(getTopicSubject(topics[5], topics)).toBeUndefined(); // orphan
  });

  it("survives a parent cycle", () => {
    const loop = [t("x", "X", { parentTopicId: "y" }), t("y", "Y", { parentTopicId: "x" })];
    expect(getTopicSubject(loop[0], loop)).toBeUndefined();
  });
});

describe("getBreadcrumb", () => {
  it("returns the chain from the root down to the topic, inclusive", () => {
    expect(getBreadcrumb("c", topics).map((x) => x.title)).toEqual(["Zeta", "Beta", "Gamma"]);
  });
  it("returns [] for undefined or unknown ids", () => {
    expect(getBreadcrumb(undefined, topics)).toEqual([]);
    expect(getBreadcrumb("nope", topics)).toEqual([]);
  });
});

describe("getDescendantIds", () => {
  it("returns every descendant but not the topic itself", () => {
    expect(Array.from(getDescendantIds("a", topics)).sort()).toEqual(["b", "c"]);
    expect(Array.from(getDescendantIds("c", topics))).toEqual([]);
  });
  it("is safe on a cycle", () => {
    const loop = [t("x", "X", { parentTopicId: "y" }), t("y", "Y", { parentTopicId: "x" })];
    expect(Array.from(getDescendantIds("x", loop))).toEqual(["y"]);
  });
});

describe("filterTopics", () => {
  it("matches title and description case-insensitively", () => {
    expect(filterTopics(topics, { query: "ALPHA", subjectFilter: null }).map((x) => x._id)).toEqual(["d"]);
    expect(filterTopics(topics, { query: "hello", subjectFilter: null }).map((x) => x._id)).toEqual(["a"]);
    expect(filterTopics(topics, { query: "", subjectFilter: null })).toHaveLength(6);
  });

  it("filters by subject using the inherited subject by default", () => {
    expect(filterTopics(topics, { query: "", subjectFilter: "s1" }).map((x) => x._id)).toEqual(["a", "b", "c"]);
  });

  it("filters Unassigned with inherited or direct matching", () => {
    expect(filterTopics(topics, { query: "", subjectFilter: "unassigned" }).map((x) => x._id)).toEqual(["e", "f"]);
    expect(
      filterTopics(topics, { query: "", subjectFilter: "unassigned", subjectMatch: "direct" }).map((x) => x._id)
    ).toEqual(["b", "c", "e", "f"]);
    expect(
      filterTopics(topics, { query: "", subjectFilter: "s1", subjectMatch: "direct" }).map((x) => x._id)
    ).toEqual(["a"]);
  });
});

describe("countBySubject", () => {
  it("direct mode counts only a topic's own subject (Edit rail)", () => {
    expect(countBySubject(topics, subjects, "direct")).toEqual({
      all: 6,
      bySubject: { s1: 1, s2: 1 },
      unassigned: 4,
    });
  });

  it("inherited mode also counts topics that inherit a subject (Read rail)", () => {
    expect(countBySubject(topics, subjects, "inherited")).toEqual({
      all: 6,
      bySubject: { s1: 3, s2: 1 },
      unassigned: 2,
    });
  });
});
