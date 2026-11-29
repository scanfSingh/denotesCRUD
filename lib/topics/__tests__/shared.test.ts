import { SHARED_FILTER, filterShared, flattenShared, groupBySharer } from "@/lib/topics/shared";
import type { SharedTopic } from "@/app/actions";

const share = (id: string, by: string, name: string, at: string, topics: { id: string; title: string; description?: string }[]): SharedTopic => ({
  _id: id,
  sharedBy: by,
  sharedByName: name,
  sharedWith: ["me"],
  topicIds: topics.map((t) => t.id),
  topics: topics.map((t) => ({ _id: t.id, title: t.title, description: t.description ?? "", linkedTopics: [] })),
  createdAt: new Date(at),
});

const shares = [
  share("s1", "u1", "Ann", "2024-01-01", [{ id: "a", title: "Alpha" }, { id: "b", title: "Beta", description: "<p>graphs</p>" }]),
  share("s2", "u2", "Bob", "2024-03-01", [{ id: "c", title: "Gamma" }]),
  share("s3", "u2", "Bob", "2024-02-01", [{ id: "a", title: "Alpha (older copy)" }]),
];

describe("shared helpers", () => {
  it("SHARED_FILTER is not a valid Mongo id", () => {
    expect(SHARED_FILTER).toBe("shared");
    expect(/^[0-9a-f]{24}$/i.test(SHARED_FILTER)).toBe(false);
  });

  it("flattenShared orders newest share first and dedupes by topic id (newest share wins)", () => {
    const items = flattenShared(shares);
    expect(items.map((i) => i._id)).toEqual(["c", "a", "b"]);
    const a = items.find((i) => i._id === "a")!;
    expect(a.title).toBe("Alpha (older copy)");
    expect(a.sharedByName).toBe("Bob");
    expect(a.sharedBy).toBe("u2");
    expect(new Date(a.sharedAt!).toISOString()).toBe(new Date("2024-02-01").toISOString());
  });

  it("flattenShared tolerates shares without topics or a name", () => {
    const bare = { ...share("s9", "u9", "", "2024-01-01", []), topics: undefined, sharedByName: undefined } as SharedTopic;
    expect(flattenShared([bare])).toEqual([]);
    const unnamed = share("s8", "u8", "", "2024-01-01", [{ id: "z", title: "Z" }]);
    expect(flattenShared([unnamed])[0].sharedByName).toBe("Unknown");
  });

  it("filterShared matches title and description case-insensitively", () => {
    const items = flattenShared(shares);
    expect(filterShared(items, "").length).toBe(3);
    expect(filterShared(items, "GAMMA").map((i) => i._id)).toEqual(["c"]);
    expect(filterShared(items, "graphs").map((i) => i._id)).toEqual(["b"]);
    expect(filterShared(items, "nope")).toEqual([]);
  });

  it("groupBySharer groups per sharer keeping order", () => {
    const groups = groupBySharer(flattenShared(shares));
    expect(groups.map((g) => [g.sharedByName, g.items.map((i) => i._id)])).toEqual([
      ["Bob", ["c", "a"]],
      ["Ann", ["b"]],
    ]);
  });
});
