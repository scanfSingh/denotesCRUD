/** @jest-environment node */
const mockFindOne = jest.fn();
const mockFindOneAndUpdate = jest.fn();
const mockUpdateOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({
      db: () => ({
        collection: () => ({ findOne: mockFindOne, findOneAndUpdate: mockFindOneAndUpdate, updateOne: mockUpdateOne }),
      }),
    }),
  },
}));

import * as fs from "fs";
import * as path from "path";
import { featureFlags, getStaticFlag } from "@/lib/featureFlags";

let mod: typeof import("@/lib/featureFlagOverrides");
const stored = (v: boolean) => ({ _id: "featureFlags", flags: { ...featureFlags, ui: { ...featureFlags.ui, darkMode: v } } });

beforeEach(() => {
  jest.resetModules();
  jest.resetAllMocks();
  jest.useFakeTimers();
  mod = require("@/lib/featureFlagOverrides");
  mockUpdateOne.mockResolvedValue({});
});
afterEach(() => jest.useRealTimers());

describe("getFeatureFlags", () => {
  it("reads with findOne and does not write when the doc exists", async () => {
    mockFindOne.mockResolvedValue(stored(false));
    const flags = await mod.getFeatureFlags();
    expect(flags.ui.darkMode).toBe(false);
    expect(mockFindOne).toHaveBeenCalledTimes(1);
    expect(mockFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mockUpdateOne).not.toHaveBeenCalled();
  });

  it("seeds once with an upsert when the doc is missing", async () => {
    mockFindOne.mockResolvedValue(null);
    mockFindOneAndUpdate.mockResolvedValue({ _id: "featureFlags", flags: featureFlags });
    const flags = await mod.getFeatureFlags();
    expect(mockFindOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(mockFindOneAndUpdate.mock.calls[0][2]).toMatchObject({ upsert: true });
    expect(flags.ui.darkMode).toBe(featureFlags.ui.darkMode);
  });

  it("serves a second read within 30s from memory and re-reads after", async () => {
    mockFindOne.mockResolvedValue(stored(true));
    await mod.getFeatureFlags();
    jest.advanceTimersByTime(29_000);
    await mod.getFeatureFlags();
    expect(mockFindOne).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(2_000);
    await mod.getFeatureFlags();
    expect(mockFindOne).toHaveBeenCalledTimes(2);
  });

  it("invalidates the cache on set and reset", async () => {
    mockFindOne.mockResolvedValue(stored(true));
    expect((await mod.getFeatureFlags()).ui.darkMode).toBe(true);
    await mod.setFeatureFlagValue("ui.darkMode", false);
    mockFindOne.mockResolvedValue(stored(false));
    expect((await mod.getFeatureFlags()).ui.darkMode).toBe(false);
    expect(mockFindOne).toHaveBeenCalledTimes(2);

    await mod.resetFeatureFlagValue("ui.darkMode");
    expect(mockUpdateOne.mock.calls[1][1].$set["flags.ui.darkMode"]).toBe(getStaticFlag("ui.darkMode"));
    await mod.getFeatureFlags();
    expect(mockFindOne).toHaveBeenCalledTimes(3);
  });

  it("returns the last cached value on a DB error after expiry", async () => {
    mockFindOne.mockResolvedValueOnce(stored(false));
    await mod.getFeatureFlags();
    jest.advanceTimersByTime(31_000);
    mockFindOne.mockRejectedValue(new Error("down"));
    expect((await mod.getFeatureFlags()).ui.darkMode).toBe(false);
  });

  it("throws on a DB error with nothing cached (callers fall back to static defaults)", async () => {
    mockFindOne.mockRejectedValue(new Error("down"));
    await expect(mod.getFeatureFlags()).rejects.toThrow("down");
  });
});

describe("propagation docs", () => {
  const root = path.resolve(__dirname, "../..");
  it("FEATURE_FLAGS.md and the admin flags page mention the 30s delay", () => {
    expect(fs.readFileSync(path.join(root, "FEATURE_FLAGS.md"), "utf8")).toMatch(/up to 30 seconds/);
    expect(fs.readFileSync(path.join(root, "app/admin/components/FlagsClient.tsx"), "utf8")).toMatch(/up to 30 seconds/);
  });
});
