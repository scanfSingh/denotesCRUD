/** @jest-environment node */
import type { Db } from "mongodb";
import { logger } from "@/lib/logger";
import { APP_INDEXES } from "@/lib/db/indexes";
import { ensureShareIndexes, __resetShareIndexesForTests } from "../shareIndexes";

jest.mock("@/lib/logger", () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));

const createIndex = jest.fn();
const collection = jest.fn(() => ({ createIndex }));
const db = { collection } as unknown as Db;

beforeEach(() => {
  jest.clearAllMocks();
  createIndex.mockReset().mockResolvedValue("ok");
  __resetShareIndexesForTests();
});

describe("ensureShareIndexes", () => {
  it("creates the unique pair index once across calls", async () => {
    await Promise.all([ensureShareIndexes(db), ensureShareIndexes(db)]);
    await ensureShareIndexes(db);
    expect(collection).toHaveBeenCalledWith("sharedTopics");
    expect(createIndex).toHaveBeenCalledTimes(1);
    expect(createIndex).toHaveBeenCalledWith({ sharedBy: 1, sharedWith: 1 }, { unique: true });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("resolves on failure, warns without error detail and retries on the next call", async () => {
    createIndex.mockRejectedValueOnce(new Error("E11000 dup key 507f1f77bcf86cd799439011"));
    await expect(ensureShareIndexes(db)).resolves.toBeUndefined();
    expect((logger.warn as jest.Mock).mock.calls).toEqual([
      ["lib/topics/shareIndexes", "Could not ensure share index", { operation: "ensureShareIndexes" }],
    ]);
    await ensureShareIndexes(db);
    await ensureShareIndexes(db);
    expect(createIndex).toHaveBeenCalledTimes(2);
  });

  it("is not part of the hot-path index list", () => {
    expect(APP_INDEXES.map((d) => d.collection)).not.toContain("sharedTopics");
  });
});
