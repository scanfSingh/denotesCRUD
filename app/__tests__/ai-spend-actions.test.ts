/** @jest-environment node */
const mockIsAdmin = jest.fn();
jest.mock("../actions", () => ({ isCurrentUserAdmin: () => mockIsAdmin() }));
const mockRevalidate = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => mockRevalidate(...a) }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockSet = jest.fn();
const mockClear = jest.fn();
const mockCap = jest.fn();
jest.mock("@/lib/ai/budget", () => ({
  isValidCap: (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 10000,
  setCapOverride: (...a: unknown[]) => mockSet(...a),
  clearCapOverride: (...a: unknown[]) => mockClear(...a),
  getEffectiveCap: (...a: unknown[]) => mockCap(...a),
}));
const mockSummary = jest.fn();
jest.mock("@/lib/ai/spend", () => ({
  getMonthSpendSummary: (...a: unknown[]) => mockSummary(...a),
  monthKey: () => "2026-12",
}));

import { getAiSpendDashboard, resetAiBudgetCap, setAiBudgetCap } from "../ai-spend-actions";

beforeEach(() => {
  jest.clearAllMocks();
  mockIsAdmin.mockResolvedValue(true);
  mockSet.mockResolvedValue(undefined);
  mockClear.mockResolvedValue(undefined);
});

describe("setAiBudgetCap", () => {
  it("rejects non-admins without touching the database", async () => {
    mockIsAdmin.mockResolvedValue(false);
    await expect(setAiBudgetCap("groq", 5)).resolves.toEqual({ success: false, error: "Unauthorized" });
    expect(mockSet).not.toHaveBeenCalled();
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it.each([Number.NaN, Infinity, -Infinity, -1, 10001, "5" as unknown as number, null as unknown as number])(
    "rejects invalid value %p",
    async (value) => {
      const res = await setAiBudgetCap("groq", value);
      expect(res.success).toBe(false);
      expect(mockSet).not.toHaveBeenCalled();
    }
  );

  it("rejects unknown providers", async () => {
    expect((await setAiBudgetCap("anthropic", 5)).success).toBe(false);
    expect((await setAiBudgetCap("__proto__", 5)).success).toBe(false);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it.each([0, 10000, 7.5])("accepts %p and revalidates the admin layout", async (value) => {
    await expect(setAiBudgetCap("gemini", value)).resolves.toEqual({ success: true });
    expect(mockSet).toHaveBeenCalledWith("gemini", value);
    expect(mockRevalidate).toHaveBeenCalledWith("/admin", "layout");
  });

  it("returns a failure when the store throws", async () => {
    mockSet.mockRejectedValue(new Error("down"));
    expect(await setAiBudgetCap("gemini", 1)).toEqual({ success: false, error: "Failed to save cap" });
  });
});

describe("resetAiBudgetCap", () => {
  it("rejects non-admins and unknown providers", async () => {
    mockIsAdmin.mockResolvedValue(false);
    expect((await resetAiBudgetCap("groq")).success).toBe(false);
    mockIsAdmin.mockResolvedValue(true);
    expect((await resetAiBudgetCap("nope")).success).toBe(false);
    expect(mockClear).not.toHaveBeenCalled();
  });

  it("clears the override and revalidates", async () => {
    await expect(resetAiBudgetCap("openai")).resolves.toEqual({ success: true });
    expect(mockClear).toHaveBeenCalledWith("openai");
    expect(mockRevalidate).toHaveBeenCalledWith("/admin", "layout");
  });
});

describe("getAiSpendDashboard", () => {
  it("rejects non-admins", async () => {
    mockIsAdmin.mockResolvedValue(false);
    expect(await getAiSpendDashboard()).toEqual({ success: false, error: "Unauthorized" });
    expect(mockSummary).not.toHaveBeenCalled();
  });

  it("returns USD figures, cap and cap source per provider", async () => {
    mockSummary.mockResolvedValue([
      { provider: "openai", costMicroUsd: 1_500_000, requests: 3, lastMonthMicroUsd: 250_000 },
      { provider: "gemini", costMicroUsd: 0, requests: 0, lastMonthMicroUsd: 0 },
      { provider: "groq", costMicroUsd: 6_000_000, requests: 9, lastMonthMicroUsd: 0 },
    ]);
    mockCap.mockImplementation(async (p: string) =>
      p === "groq" ? { cap: 3, source: "override" } : { cap: 20, source: "default" }
    );
    const res = await getAiSpendDashboard();
    expect(res).toMatchObject({ success: true, month: "2026-12" });
    if (!res.success) throw new Error("unreachable");
    expect(res.providers.map((p) => p.provider)).toEqual(["openai", "gemini", "groq"]);
    expect(res.providers[0]).toMatchObject({ monthSpendUsd: 1.5, lastMonthUsd: 0.25, requests: 3, capSource: "default", cap: 20 });
    expect(res.providers[2]).toMatchObject({ capSource: "override", cap: 3 });
    expect(res.providers[0].billingUrl).toBe("platform.openai.com/settings/organization/limits");
  });

  it("returns an error result when loading fails", async () => {
    mockSummary.mockRejectedValue(new Error("down"));
    expect(await getAiSpendDashboard()).toEqual({ success: false, error: "Failed to load AI spend" });
  });
});
