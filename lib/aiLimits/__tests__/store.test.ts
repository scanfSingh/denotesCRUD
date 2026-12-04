const mockFindOneAndUpdate = jest.fn();
const mockCreateIndex = jest.fn();
const mockUpdateOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({
      db: () => ({
        collection: () => ({
          findOneAndUpdate: mockFindOneAndUpdate,
          createIndex: mockCreateIndex,
          updateOne: mockUpdateOne,
        }),
      }),
    }),
  },
}));

import { decrementUsage, ensureAiUsageIndexes, incrementUsage, resetAiUsageIndexesForTests } from "../store";

const RESETS = new Date("2026-03-02T00:00:00.000Z");

beforeEach(() => {
  jest.clearAllMocks();
  resetAiUsageIndexesForTests();
  mockCreateIndex.mockResolvedValue("ok");
});

describe("incrementUsage", () => {
  it("does one atomic upsert with $inc and $setOnInsert expiresAt", async () => {
    mockFindOneAndUpdate.mockResolvedValue({ count: 3 });
    await expect(incrementUsage("u1", "rag", "2026-03-01", RESETS)).resolves.toBe(3);
    expect(mockFindOneAndUpdate).toHaveBeenCalledTimes(1);
    const [filter, update, options] = mockFindOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({ userId: "u1", feature: "rag", day: "2026-03-01" });
    expect(update.$inc).toEqual({ count: 1 });
    expect(update.$setOnInsert.expiresAt).toBeInstanceOf(Date);
    expect(update.$setOnInsert.expiresAt.getTime()).toBeGreaterThan(RESETS.getTime());
    expect(options).toEqual({ upsert: true, returnDocument: "after" });
  });

  it("retries once on a duplicate-key race", async () => {
    mockFindOneAndUpdate.mockRejectedValueOnce({ code: 11000 }).mockResolvedValueOnce({ count: 2 });
    await expect(incrementUsage("u1", "cv", "2026-03-01", RESETS)).resolves.toBe(2);
    expect(mockFindOneAndUpdate).toHaveBeenCalledTimes(2);
  });

  it("does not retry other errors", async () => {
    mockFindOneAndUpdate.mockRejectedValue(new Error("down"));
    await expect(incrementUsage("u1", "cv", "2026-03-01", RESETS)).rejects.toThrow("down");
    expect(mockFindOneAndUpdate).toHaveBeenCalledTimes(1);
  });
});

describe("ensureAiUsageIndexes", () => {
  it("creates the unique compound and TTL indexes once", async () => {
    await ensureAiUsageIndexes();
    await ensureAiUsageIndexes();
    expect(mockCreateIndex).toHaveBeenCalledTimes(2);
    expect(mockCreateIndex).toHaveBeenCalledWith({ userId: 1, feature: 1, day: 1 }, { unique: true });
    expect(mockCreateIndex).toHaveBeenCalledWith({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  });
});

describe("decrementUsage", () => {
  it("decrements only a positive counter", async () => {
    mockUpdateOne.mockResolvedValue({});
    await decrementUsage("u1", "rag", "2026-03-01");
    expect(mockUpdateOne).toHaveBeenCalledWith(
      { userId: "u1", feature: "rag", day: "2026-03-01", count: { $gt: 0 } },
      { $inc: { count: -1 } }
    );
  });

  it("never throws", async () => {
    mockUpdateOne.mockRejectedValue(new Error("down"));
    jest.spyOn(console, "warn").mockImplementation(() => {});
    await expect(decrementUsage("u1", "rag", "2026-03-01")).resolves.toBeUndefined();
  });
});
