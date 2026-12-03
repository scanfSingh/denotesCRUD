/** @jest-environment node */
const mockCreateIndex = jest.fn();
const mockUpdateOne = jest.fn();
const mockFindOneAndUpdate = jest.fn();
let connectFails = false;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => {
      if (connectFails) throw new Error("down");
      return {
        db: () => ({
          collection: () => ({
            createIndex: mockCreateIndex,
            updateOne: mockUpdateOne,
            findOneAndUpdate: mockFindOneAndUpdate,
          }),
        }),
      };
    },
  },
}));

import { consumeAuthLimit, hashKey, resetAuthRateLimitForTests } from "../authRateLimit";

beforeEach(() => {
  jest.clearAllMocks();
  resetAuthRateLimitForTests();
  connectFails = false;
});

describe("hashKey", () => {
  it("is a lowercase-normalised sha256 hex that hides the raw value", () => {
    const h = hashKey(" User@Example.com ");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(hashKey("user@example.com"));
    expect(h).not.toContain("example");
  });
});

describe("consumeAuthLimit", () => {
  it("creates unique and TTL indexes and increments atomically", async () => {
    mockFindOneAndUpdate.mockResolvedValue({ count: 1 });
    const res = await consumeAuthLimit(`resend:email:${hashKey("a@b.co")}`, 3, 1000);
    expect(res).toEqual({ allowed: true, count: 1 });
    expect(mockCreateIndex).toHaveBeenCalledWith({ key: 1 }, { unique: true });
    expect(mockCreateIndex).toHaveBeenCalledWith({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    const [filter, update, opts] = mockFindOneAndUpdate.mock.calls[0];
    expect(filter.key).toMatch(/^resend:email:[0-9a-f]{64}$/);
    expect(JSON.stringify(mockFindOneAndUpdate.mock.calls)).not.toContain("a@b.co");
    expect(update.$inc).toEqual({ count: 1 });
    expect(opts).toMatchObject({ upsert: true, returnDocument: "after" });
  });

  it("denies once the count exceeds the limit", async () => {
    mockFindOneAndUpdate.mockResolvedValueOnce({ count: 3 }).mockResolvedValueOnce({ count: 4 });
    expect((await consumeAuthLimit("k", 3, 1000)).allowed).toBe(true);
    expect((await consumeAuthLimit("k", 3, 1000)).allowed).toBe(false);
  });

  it("retries once on a duplicate key race", async () => {
    mockFindOneAndUpdate.mockRejectedValueOnce({ code: 11000 }).mockResolvedValueOnce({ count: 1 });
    expect((await consumeAuthLimit("k", 3, 1000)).allowed).toBe(true);
    expect(mockFindOneAndUpdate).toHaveBeenCalledTimes(2);
  });

  it("fails closed on store errors", async () => {
    connectFails = true;
    expect((await consumeAuthLimit("k", 3, 1000)).allowed).toBe(false);
    connectFails = false;
    resetAuthRateLimitForTests();
    mockFindOneAndUpdate.mockRejectedValue(new Error("boom"));
    expect((await consumeAuthLimit("k", 3, 1000)).allowed).toBe(false);
  });
});
