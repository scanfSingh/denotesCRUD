/** @jest-environment node */
const mockAdmin = jest.fn();
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: () => mockAdmin() }));
const mockFlags = jest.fn();
jest.mock("@/lib/export/enabled", () => ({ resolvedFlags: () => mockFlags() }));
const mockRead = jest.fn();
const mockSave = jest.fn();
jest.mock("@/lib/privacy/settings", () => ({
  ...jest.requireActual("@/lib/privacy/settings"),
  readPrivacySettings: () => mockRead(),
  savePrivacySettings: (v: unknown) => mockSave(v),
}));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn() }));
const mockRevalidate = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => mockRevalidate(...a) }));

import { getPrivacyAdminData, savePrivacySettingsAction } from "../admin-privacy-actions";

const full = { operatorName: "Operator A", contactEmail: "contact@example.com", cvRetention: "Period A" };

beforeEach(() => {
  jest.resetAllMocks();
  mockAdmin.mockResolvedValue(true);
  mockFlags.mockResolvedValue({ privacy: { page: true } });
  mockRead.mockResolvedValue(full);
});

it("both actions refuse non-admins", async () => {
  mockAdmin.mockResolvedValue(false);
  expect(await getPrivacyAdminData()).toMatchObject({ success: false });
  expect(await savePrivacySettingsAction(full)).toMatchObject({ success: false });
  expect(mockRead).not.toHaveBeenCalled();
  expect(mockSave).not.toHaveBeenCalled();
});

it("says what is missing and whether the page is published", async () => {
  mockRead.mockResolvedValue({ ...full, contactEmail: "" });
  expect(await getPrivacyAdminData()).toMatchObject({
    success: true,
    view: { missing: ["contactEmail"], flagOn: true, published: false },
  });
  mockRead.mockResolvedValue(full);
  mockFlags.mockResolvedValue({ privacy: { page: false } });
  expect(await getPrivacyAdminData()).toMatchObject({ view: { missing: [], flagOn: false, published: false } });
});

it("a failed read gives no values", async () => {
  mockRead.mockRejectedValue(new Error("down"));
  expect(await getPrivacyAdminData()).toEqual({ success: false, error: expect.any(String) });
});

it("saves trimmed values and refreshes the links", async () => {
  const result = await savePrivacySettingsAction({ ...full, operatorName: " Operator A " });
  expect(mockSave).toHaveBeenCalledWith(full);
  expect(result).toMatchObject({ success: true, view: { settings: full, published: true } });
  expect(mockRevalidate).toHaveBeenCalledWith("/", "layout");
});

it("one bad field saves nothing", async () => {
  expect(await savePrivacySettingsAction({ ...full, contactEmail: "nobody" })).toEqual({
    success: false,
    errors: { contactEmail: "email" },
  });
  expect(mockSave).not.toHaveBeenCalled();
});

it("reports a failed save", async () => {
  mockSave.mockRejectedValue(new Error("down"));
  expect(await savePrivacySettingsAction(full)).toEqual({
    success: false,
    error: "Couldn't save. Nothing was changed. Try again.",
  });
});
