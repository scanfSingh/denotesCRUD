/** @jest-environment node */
const updateOne = jest.fn();
const connect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: (...a: unknown[]) => connect(...a) } }));
jest.mock("@/lib/db/indexes", () => ({ ensureAppIndexes: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@/lib/logger", () => ({ logWarn: jest.fn(), logError: jest.fn(), logger: { warn: jest.fn() } }));
const flags = { analytics: { enabled: true } };
jest.mock("@/lib/featureFlags", () => ({ get featureFlags() { return flags; } }));

import { trackEvent } from "../events";

beforeEach(() => {
  jest.clearAllMocks();
  flags.analytics.enabled = true;
  updateOne.mockResolvedValue({});
  connect.mockResolvedValue({ db: () => ({ collection: () => ({ updateOne }) }) });
});

describe("trackEvent", () => {
  it("upserts with $setOnInsert so the first occurrence wins", async () => {
    await trackEvent("u1", "signup");
    await trackEvent("u1", "signup");
    expect(updateOne).toHaveBeenCalledTimes(2);
    const [filter, update, opts] = updateOne.mock.calls[0];
    expect(filter).toEqual({ userId: "u1", name: "signup" });
    expect(Object.keys(update)).toEqual(["$setOnInsert"]);
    expect(opts).toEqual({ upsert: true });
  });
  it("writes only userId, name and createdAt (no PII even with extra args)", async () => {
    await (trackEvent as (...a: unknown[]) => Promise<void>)("u1", "cv_uploaded", { email: "a@b.c", ip: "1.1.1.1" });
    const [filter, update] = updateOne.mock.calls[0];
    expect(Object.keys(filter).sort()).toEqual(["name", "userId"]);
    expect(Object.keys(update.$setOnInsert)).toEqual(["createdAt"]);
  });
  it("swallows duplicate-key errors", async () => {
    updateOne.mockRejectedValue({ code: 11000 });
    await expect(trackEvent("u1", "signup")).resolves.toBeUndefined();
  });
  it("never rejects when connect or update throws", async () => {
    connect.mockRejectedValue(new Error("down"));
    await expect(trackEvent("u1", "signup")).resolves.toBeUndefined();
    connect.mockResolvedValue({ db: () => ({ collection: () => ({ updateOne }) }) });
    updateOne.mockRejectedValue(new Error("boom"));
    await expect(trackEvent("u1", "signup")).resolves.toBeUndefined();
  });
  it("drops invalid user ids and unknown names", async () => {
    await trackEvent("", "signup");
    await trackEvent(undefined, "signup");
    await trackEvent({}, "signup");
    await trackEvent("u1", "interview_started");
    await trackEvent("u1", 5);
    expect(connect).not.toHaveBeenCalled();
  });
  it("is a no-op when analytics is off", async () => {
    flags.analytics.enabled = false;
    await trackEvent("u1", "signup");
    expect(connect).not.toHaveBeenCalled();
  });
});
