/** @jest-environment node */
const findOne = jest.fn();
const updateOne = jest.fn();

jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id: string) {}
    toString() {
      return this.id;
    }
  },
}));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ findOne, updateOne }) }) }) },
}));

import {
  acquireLock,
  addDismissedCvKey,
  clearDismissedCvKeys,
  getDismissedCvKeys,
  setDismissed,
  startUpload,
} from "../stateStore";

const UID = "507f1f77bcf86cd799439011";

beforeEach(() => {
  jest.resetAllMocks();
  updateOne.mockResolvedValue({ matchedCount: 1 });
});

describe("startUpload rate limiting", () => {
  const now = new Date("2026-03-10T12:00:00Z");

  it("allows the first upload and records it", async () => {
    findOne.mockResolvedValue(null);
    expect(await startUpload(UID, now)).toEqual({ ok: true });
    const update = updateOne.mock.calls[0][1];
    expect(update.$set.uploads).toEqual({ lastAt: now, dayKey: "2026-03-10", dayCount: 1 });
    expect(updateOne.mock.calls[0][0]._id.toString()).toBe(UID);
  });

  it("rejects an upload within the 30 s cooldown", async () => {
    findOne.mockResolvedValue({ uploads: { lastAt: new Date(now.getTime() - 10_000), dayKey: "2026-03-10", dayCount: 1 } });
    const res = await startUpload(UID, now);
    expect(res).toMatchObject({ ok: false, reason: "cooldown", retryAfterSeconds: 20 });
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("rejects the 11th upload of the day", async () => {
    findOne.mockResolvedValue({ uploads: { lastAt: new Date(now.getTime() - 60_000), dayKey: "2026-03-10", dayCount: 10 } });
    expect(await startUpload(UID, now)).toMatchObject({ ok: false, reason: "daily_cap" });
  });

  it("resets the counter the next day", async () => {
    findOne.mockResolvedValue({ uploads: { lastAt: new Date("2026-03-10T23:59:00Z"), dayKey: "2026-03-10", dayCount: 10 } });
    const next = new Date("2026-03-11T08:00:00Z");
    expect(await startUpload(UID, next)).toEqual({ ok: true });
    expect(updateOne.mock.calls[0][1].$set.uploads.dayCount).toBe(1);
  });
});

describe("dismissal", () => {
  it("sets and unsets for the user id only", async () => {
    await setDismissed(UID, true);
    expect(updateOne.mock.calls[0][0]._id.toString()).toBe(UID);
    expect(updateOne.mock.calls[0][1].$set.cvPromptDismissedAt).toBeInstanceOf(Date);
    await setDismissed(UID, false);
    expect(updateOne.mock.calls[1][1]).toEqual({ $unset: { cvPromptDismissedAt: "" } });
  });
});

describe("lock", () => {
  it("only matches a missing or stale lock and reports whether it was taken", async () => {
    const now = new Date("2026-03-10T12:00:00Z");
    expect(await acquireLock(UID, now)).toBe(true);
    const filter = updateOne.mock.calls[0][0];
    expect(filter.$or).toEqual([
      { "generation.lockedAt": { $exists: false } },
      { "generation.lockedAt": { $lt: new Date(now.getTime() - 2 * 60_000) } },
    ]);
    updateOne.mockResolvedValue({ matchedCount: 0 });
    expect(await acquireLock(UID, now)).toBe(false);
  });
});

describe("tombstones", () => {
  it("adds with $addToSet, user scoped and capped at 200", async () => {
    expect(await addDismissedCvKey(UID, "react")).toBe(true);
    const [filter, update, opts] = updateOne.mock.calls[0];
    expect(filter._id.toString()).toBe(UID);
    expect(filter).toHaveProperty(["dismissedCvKeys.199"], { $exists: false });
    expect(update).toEqual({ $addToSet: { dismissedCvKeys: "react" } });
    expect(opts).toEqual({ upsert: true });
  });

  it("returns false when the cap makes the upsert collide", async () => {
    updateOne.mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 }));
    expect(await addDismissedCvKey(UID, "react")).toBe(false);
  });

  it("rethrows other errors", async () => {
    updateOne.mockRejectedValue(new Error("boom"));
    await expect(addDismissedCvKey(UID, "react")).rejects.toThrow("boom");
  });

  it("reads and clears the user's keys", async () => {
    findOne.mockResolvedValue({ dismissedCvKeys: ["a", "b"] });
    expect(await getDismissedCvKeys(UID)).toEqual(["a", "b"]);
    expect(await clearDismissedCvKeys(UID)).toBe(2);
    expect(updateOne.mock.calls[0][1]).toEqual({ $set: { dismissedCvKeys: [] } });
    expect(updateOne.mock.calls[0][0]._id.toString()).toBe(UID);
  });

  it("does not write when there is nothing to clear", async () => {
    findOne.mockResolvedValue(null);
    expect(await clearDismissedCvKeys(UID)).toBe(0);
    expect(updateOne).not.toHaveBeenCalled();
  });
});

describe("interview feedback append preference", () => {
  it("defaults to on when the field is absent or the doc is missing", async () => {
    const { getFeedbackAppendEnabled } = await import("../stateStore");
    findOne.mockResolvedValue(null);
    expect(await getFeedbackAppendEnabled(UID)).toBe(true);
    findOne.mockResolvedValue({});
    expect(await getFeedbackAppendEnabled(UID)).toBe(true);
    findOne.mockResolvedValue({ interviewFeedbackAppend: false });
    expect(await getFeedbackAppendEnabled(UID)).toBe(false);
  });

  it("persists the choice scoped to the user", async () => {
    const { setFeedbackAppendEnabled } = await import("../stateStore");
    await setFeedbackAppendEnabled(UID, false);
    const [filter, update, opts] = updateOne.mock.calls[0];
    expect(filter._id.toString()).toBe(UID);
    expect(update).toEqual({ $set: { interviewFeedbackAppend: false } });
    expect(opts).toEqual({ upsert: true });
  });
});
