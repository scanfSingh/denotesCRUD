const findOneAndUpdate = jest.fn();
const findOne = jest.fn();
const toArray = jest.fn();
const find = jest.fn((..._args: unknown[]) => ({ toArray }));

jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id: string) {}
  },
}));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ findOneAndUpdate, findOne, find }) }) }) },
}));
jest.mock("@/lib/db/indexes", () => ({ ensureAppIndexes: jest.fn().mockResolvedValue(undefined) }));

import { assignPracticeDay, listTopicTitles } from "../store";

const uid = "507f1f77bcf86cd799439011";
const pick = { topic: "Redis", question: "Explain Redis" };
const doc = { day: "2026-12-05", ...pick, status: "assigned" };

beforeEach(() => jest.clearAllMocks());

describe("assignPracticeDay", () => {
  it("upserts and returns the stored doc in one call", async () => {
    findOneAndUpdate.mockResolvedValue(doc);
    expect(await assignPracticeDay(uid, "2026-12-05", pick)).toBe(doc);
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(findOneAndUpdate.mock.calls[0][2]).toEqual({ upsert: true, returnDocument: "after" });
    expect(findOneAndUpdate.mock.calls[0][1]).toHaveProperty("$setOnInsert");
    expect(findOne).not.toHaveBeenCalled();
  });

  it("falls back to findOne on a duplicate-key race", async () => {
    findOneAndUpdate.mockRejectedValue({ code: 11000 });
    findOne.mockResolvedValue(doc);
    expect(await assignPracticeDay(uid, "2026-12-05", pick)).toBe(doc);
    expect(findOne).toHaveBeenCalledTimes(1);
  });

  it("rethrows other errors", async () => {
    findOneAndUpdate.mockRejectedValue(new Error("down"));
    await expect(assignPracticeDay(uid, "2026-12-05", pick)).rejects.toThrow("down");
  });
});

describe("listTopicTitles", () => {
  it("scopes by user and projects only the title", async () => {
    toArray.mockResolvedValue([{ title: "A" }, { title: "B" }]);
    expect(await listTopicTitles(uid)).toEqual(["A", "B"]);
    expect(find.mock.calls[0][0]).toEqual({ userId: expect.anything() });
    expect(find.mock.calls[0][1]).toEqual({ projection: { title: 1 } });
  });
});
