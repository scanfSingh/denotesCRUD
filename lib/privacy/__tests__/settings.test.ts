/** @jest-environment node */
const mockFindOne = jest.fn();
const mockUpdateOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ findOne: mockFindOne, updateOne: mockUpdateOne }) }) }) },
}));
const mockFlags = jest.fn();
jest.mock("@/lib/export/enabled", () => ({ resolvedFlags: () => mockFlags() }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn() }));

import { featureFlags } from "@/lib/featureFlags";
import {
  getPublishedPrivacy,
  missingPrivacyFields,
  readPrivacySettings,
  savePrivacySettings,
  validatePrivacySettings,
} from "../settings";

const full = { operatorName: "Operator A", contactEmail: "contact@example.com", cvRetention: "Period A" };
const flag = (page: boolean) => mockFlags.mockResolvedValue({ privacy: { page } });

beforeEach(async () => {
  jest.resetAllMocks();
  flag(true);
  mockUpdateOne.mockResolvedValue({});
  await savePrivacySettings(full); // clears the cache between tests
  mockUpdateOne.mockClear();
});

it("the flag is off by default", () => {
  expect(featureFlags.privacy.page).toBe(false);
});

it("is empty when nothing was saved", async () => {
  mockFindOne.mockResolvedValue(null);
  const value = await readPrivacySettings();
  expect(value).toEqual({ operatorName: "", contactEmail: "", cvRetention: "" });
  expect(missingPrivacyFields(value)).toEqual(["operatorName", "contactEmail", "cvRetention"]);
});

it("publishes only when all three are set, and not from a failed read, which is not cached", async () => {
  for (const key of ["operatorName", "contactEmail", "cvRetention"] as const) {
    mockFindOne.mockResolvedValue({ ...full, [key]: "" });
    await savePrivacySettings(full);
    expect(await getPublishedPrivacy()).toBeNull();
  }
  await savePrivacySettings(full);
  mockFindOne.mockRejectedValueOnce(new Error("down"));
  expect(await getPublishedPrivacy()).toBeNull();
  mockFindOne.mockResolvedValue({ _id: "privacySettings", ...full, updatedAt: new Date() });
  expect(await getPublishedPrivacy()).toEqual(full);
});

it("does not read the settings while the flag is off", async () => {
  flag(false);
  expect(await getPublishedPrivacy()).toBeNull();
  expect(mockFindOne).not.toHaveBeenCalled();
});

it("caches the values and saving clears the cache", async () => {
  mockFindOne.mockResolvedValue(full);
  await getPublishedPrivacy();
  await getPublishedPrivacy();
  expect(mockFindOne).toHaveBeenCalledTimes(1);
  await savePrivacySettings(full);
  await getPublishedPrivacy();
  expect(mockFindOne).toHaveBeenCalledTimes(2);
  expect(mockUpdateOne).toHaveBeenCalledWith(
    { _id: "privacySettings" },
    { $set: { ...full, updatedAt: expect.any(Date) } },
    { upsert: true }
  );
});

describe("validatePrivacySettings", () => {
  const check = (patch: Record<string, unknown>) => validatePrivacySettings({ ...full, ...patch });

  it("trims; whitespace only counts as missing", () => {
    expect(check({ operatorName: "  ", contactEmail: " contact@example.com ", cvRetention: "\n" })).toEqual({
      ok: true,
      value: { operatorName: "", contactEmail: "contact@example.com", cvRetention: "" },
    });
  });

  it("accepts 100 and 200 characters and refuses one more", () => {
    expect(check({ operatorName: "a".repeat(100), cvRetention: "b".repeat(200) }).ok).toBe(true);
    expect(check({ operatorName: "a".repeat(101), cvRetention: "b".repeat(201) })).toEqual({
      ok: false,
      errors: { operatorName: "too-long", cvRetention: "too-long" },
    });
  });

  it("refuses bad addresses", () => {
    for (const contactEmail of ["nobody", "a@example.com, b@example.com", `${"a".repeat(250)}@example.com`]) {
      expect(check({ contactEmail })).toEqual({ ok: false, errors: { contactEmail: "email" } });
    }
  });

  it("allows line breaks only in the period, and refuses other control characters and non-text", () => {
    expect(check({ cvRetention: "one\r\ntwo" })).toMatchObject({ ok: true, value: { cvRetention: "one\ntwo" } });
    expect(check({ operatorName: "a\nb", cvRetention: "a\u0000b" })).toEqual({
      ok: false,
      errors: { operatorName: "invalid", cvRetention: "invalid" },
    });
    expect(check({ operatorName: 5 })).toEqual({ ok: false, errors: { operatorName: "invalid" } });
    expect(validatePrivacySettings(null).ok).toBe(false);
  });
});
