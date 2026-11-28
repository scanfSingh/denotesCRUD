import { flattenTreeIds, getAdjacentIds } from "@/lib/topics/navigation";
import { buildTree } from "@/lib/topics/tree";

const t = (id: string, title: string, parentTopicId?: string) => ({
  _id: id,
  title,
  description: "",
  parentTopicId,
  linkedTopics: [] as string[],
});

describe("flattenTreeIds", () => {
  it("is depth-first with siblings in tree order", () => {
    const tree = buildTree([t("b", "B"), t("a", "A"), t("a2", "A2", "a"), t("a1", "A1", "a"), t("a1x", "A1x", "a1")]);
    expect(flattenTreeIds(tree)).toEqual(["a", "a1", "a1x", "a2", "b"]);
  });

  it("returns an empty list for no nodes", () => {
    expect(flattenTreeIds([])).toEqual([]);
  });
});

describe("getAdjacentIds", () => {
  const ids = ["a", "b", "c"];

  it("returns neighbours in the middle", () => {
    expect(getAdjacentIds(ids, "b")).toEqual({ prev: "a", next: "c" });
  });

  it("returns null at the ends", () => {
    expect(getAdjacentIds(ids, "a")).toEqual({ prev: null, next: "b" });
    expect(getAdjacentIds(ids, "c")).toEqual({ prev: "b", next: null });
  });

  it("returns both null when the current id is absent or null", () => {
    expect(getAdjacentIds(ids, "zzz")).toEqual({ prev: null, next: null });
    expect(getAdjacentIds(ids, null)).toEqual({ prev: null, next: null });
    expect(getAdjacentIds([], "a")).toEqual({ prev: null, next: null });
  });

  it("returns both null for a single-item list", () => {
    expect(getAdjacentIds(["a"], "a")).toEqual({ prev: null, next: null });
  });
});
