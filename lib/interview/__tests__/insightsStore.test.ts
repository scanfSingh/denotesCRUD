const updateOne = jest.fn();
const findOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({ db: () => ({ collection: () => ({ updateOne, findOne }) }) }),
  },
}));
jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id: string) {}
    toString() {
      return this.id;
    }
  },
}));
jest.mock("../config", () => ({ interviewConfig: { weakScoreThreshold: 6 } }));

import { ObjectId } from "mongodb";
import { setInsightItemDone } from "../insightsStore";

const uid = "507f1f77bcf86cd799439011";

beforeEach(() => jest.clearAllMocks());

describe("setInsightItemDone", () => {
  it("filters by user id and topic key", async () => {
    updateOne.mockResolvedValue({ matchedCount: 1 });
    expect(await setInsightItemDone(uid, "docker", true)).toBe(true);
    expect(updateOne).toHaveBeenCalledWith(
      { _id: new ObjectId(uid), "topics.topicKey": "docker" },
      { $set: { "topics.$.done": true } }
    );
  });

  it("backfills topic keys on legacy plans", async () => {
    updateOne.mockResolvedValueOnce({ matchedCount: 0 }).mockResolvedValueOnce({ matchedCount: 1 });
    findOne.mockResolvedValue({ topics: [{ topic: "Docker", reason: "r", priority: "high" }] });
    expect(await setInsightItemDone(uid, "docker", true)).toBe(true);
    const set = updateOne.mock.calls[1][1].$set.topics;
    expect(set[0]).toMatchObject({ topicKey: "docker", done: true });
  });

  it("returns false when no item matches", async () => {
    updateOne.mockResolvedValue({ matchedCount: 0 });
    findOne.mockResolvedValue({ topics: [{ topic: "SQL", reason: "r", priority: "high" }] });
    expect(await setInsightItemDone(uid, "docker", true)).toBe(false);
  });
});
