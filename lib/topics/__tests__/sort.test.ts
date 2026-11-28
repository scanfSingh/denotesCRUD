import { sortTopics } from "@/lib/topics/sort";

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "", linkedTopics: [] as string[], ...extra });

const topics = [
  t("1", "Banana", { updatedAt: new Date("2024-01-01"), createdAt: new Date("2023-01-01") }),
  t("2", "apple", { updatedAt: new Date("2024-03-01"), createdAt: new Date("2023-06-01") }),
  t("3", "Cherry"),
  t("4", "Date", { updatedAt: "2024-02-01" as unknown as Date, createdAt: new Date("2024-09-01") }),
];

describe("sortTopics", () => {
  it("sorts by title A-Z by default", () => {
    expect(sortTopics(topics).map((x) => x._id)).toEqual(["2", "1", "3", "4"]);
  });

  it("sorts by updated, newest first, accepting ISO strings and putting missing last", () => {
    expect(sortTopics(topics, "updated").map((x) => x._id)).toEqual(["2", "4", "1", "3"]);
  });

  it("sorts by created, newest first, missing last", () => {
    expect(sortTopics(topics, "created").map((x) => x._id)).toEqual(["4", "2", "1", "3"]);
  });

  it("is stable for equal keys and does not mutate the input", () => {
    const same = [t("a", "Same"), t("b", "Same"), t("c", "Same")];
    expect(sortTopics(same, "title").map((x) => x._id)).toEqual(["a", "b", "c"]);
    const none = [t("x", "X"), t("y", "Y")];
    expect(sortTopics(none, "updated").map((x) => x._id)).toEqual(["x", "y"]);
    const before = topics.map((x) => x._id);
    sortTopics(topics, "updated");
    expect(topics.map((x) => x._id)).toEqual(before);
  });

  it("treats an invalid date as missing", () => {
    const list = [t("a", "A", { updatedAt: "not a date" as unknown as Date }), t("b", "B", { updatedAt: new Date("2024-01-01") })];
    expect(sortTopics(list, "updated").map((x) => x._id)).toEqual(["b", "a"]);
  });
});
