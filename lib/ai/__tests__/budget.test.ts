/** @jest-environment node */
const mockFindOne = jest.fn();
const mockUpdateOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({
      db: () => ({
        collection: () => ({
          findOne: (...a: unknown[]) => mockFindOne(...a),
          updateOne: (...a: unknown[]) => mockUpdateOne(...a),
        }),
      }),
    }),
  },
}));
const mockGetMonthSpend = jest.fn();
jest.mock("../spend", () => ({ getMonthSpend: (...a: unknown[]) => mockGetMonthSpend(...a) }));
jest.mock("@/lib/logger", () => ({ logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() } }));

import {
  AiBudgetError,
  aiBudgetMessage,
  clearCapOverride,
  enforceAiBudget,
  getEffectiveCap,
  getProviderAvailability,
  isProviderOverCap,
  resetBudgetCacheForTests,
  setCapOverride,
} from "../budget";

const ENV = ["AI_BUDGET_OPENAI_USD", "AI_BUDGET_GEMINI_USD", "AI_BUDGET_GROQ_USD", "OPENAI_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY"];
let now = 1_000_000;

beforeEach(() => {
  jest.clearAllMocks();
  resetBudgetCacheForTests();
  ENV.forEach((k) => delete process.env[k]);
  mockFindOne.mockResolvedValue(null);
  mockUpdateOne.mockResolvedValue({});
  mockGetMonthSpend.mockResolvedValue({ costMicroUsd: 0, requests: 0 });
  now = 1_000_000;
  jest.spyOn(Date, "now").mockImplementation(() => now);
});
afterEach(() => jest.restoreAllMocks());

describe("cap resolution", () => {
  it("uses built-in defaults 5/20/5", async () => {
    expect(await getEffectiveCap("openai")).toEqual({ cap: 5, source: "default" });
    expect(await getEffectiveCap("gemini")).toEqual({ cap: 20, source: "default" });
    expect(await getEffectiveCap("groq")).toEqual({ cap: 5, source: "default" });
  });

  it("env beats default; override beats env", async () => {
    process.env.AI_BUDGET_GEMINI_USD = "12.5";
    expect(await getEffectiveCap("gemini")).toEqual({ cap: 12.5, source: "env" });
    mockFindOne.mockResolvedValue({ caps: { gemini: 3 } });
    resetBudgetCacheForTests();
    expect(await getEffectiveCap("gemini")).toEqual({ cap: 3, source: "override" });
  });

  it("falls back to default for invalid env values", async () => {
    for (const bad of ["abc", "-1", "10001", "NaN", "Infinity"]) {
      process.env.AI_BUDGET_GROQ_USD = bad;
      resetBudgetCacheForTests();
      expect(await getEffectiveCap("groq")).toEqual({ cap: 5, source: "default" });
    }
  });

  it("treats off and 0 as a zero cap from env", async () => {
    process.env.AI_BUDGET_OPENAI_USD = "off";
    expect(await getEffectiveCap("openai")).toEqual({ cap: 0, source: "env" });
    process.env.AI_BUDGET_OPENAI_USD = "0";
    expect(await getEffectiveCap("openai")).toEqual({ cap: 0, source: "env" });
  });

  it("an override takes effect immediately on the writing instance", async () => {
    await getEffectiveCap("groq"); // warm the cache
    await setCapOverride("groq", 7);
    expect(mockUpdateOne).toHaveBeenCalledWith(
      { _id: "aiBudgets" },
      { $set: { "caps.groq": 7, updatedAt: expect.any(Date) } },
      { upsert: true }
    );
    mockFindOne.mockResolvedValue({ caps: { groq: 7 } });
    expect(await getEffectiveCap("groq")).toEqual({ cap: 7, source: "override" });
  });

  it("clearing the override unsets the key and invalidates the cache", async () => {
    mockFindOne.mockResolvedValue({ caps: { groq: 7 } });
    await getEffectiveCap("groq");
    await clearCapOverride("groq");
    expect(mockUpdateOne.mock.calls[0][1].$unset).toEqual({ "caps.groq": "" });
    mockFindOne.mockResolvedValue({ caps: {} });
    expect(await getEffectiveCap("groq")).toEqual({ cap: 5, source: "default" });
  });

  it("rejects invalid caps when writing", async () => {
    await expect(setCapOverride("groq", -1)).rejects.toThrow();
    await expect(setCapOverride("groq", Number.NaN)).rejects.toThrow();
  });
});

describe("60 s override cache", () => {
  it("reads Mongo once within 60 s, again after", async () => {
    await getEffectiveCap("groq");
    now += 59_000;
    await getEffectiveCap("gemini");
    expect(mockFindOne).toHaveBeenCalledTimes(1);
    now += 2_000;
    await getEffectiveCap("groq");
    expect(mockFindOne).toHaveBeenCalledTimes(2);
  });

  it("uses the last cached value when a refresh fails", async () => {
    mockFindOne.mockResolvedValueOnce({ caps: { groq: 9 } });
    expect(await getEffectiveCap("groq")).toEqual({ cap: 9, source: "override" });
    now += 61_000;
    mockFindOne.mockRejectedValue(new Error("down"));
    expect(await getEffectiveCap("groq")).toEqual({ cap: 9, source: "override" });
  });

  it("uses env/default (never no cap) when the first read fails", async () => {
    mockFindOne.mockRejectedValue(new Error("down"));
    expect(await getEffectiveCap("gemini")).toEqual({ cap: 20, source: "default" });
  });
});

describe("isProviderOverCap", () => {
  it("is true at cap 0 with zero spend", async () => {
    process.env.AI_BUDGET_GROQ_USD = "0";
    expect(await isProviderOverCap("groq")).toBe(true);
  });

  it("is true at or over the cap, false under", async () => {
    mockGetMonthSpend.mockResolvedValue({ costMicroUsd: 5_000_000, requests: 1 });
    expect(await isProviderOverCap("groq")).toBe(true);
    mockGetMonthSpend.mockResolvedValue({ costMicroUsd: 4_999_999, requests: 1 });
    expect(await isProviderOverCap("groq")).toBe(false);
  });

  it("fails open when the spend read fails", async () => {
    mockGetMonthSpend.mockRejectedValue(new Error("down"));
    expect(await isProviderOverCap("groq")).toBe(false);
  });
});

describe("enforceAiBudget", () => {
  const DEC = new Date("2026-12-04T10:00:00Z");

  it("message names the next month (UTC)", () => {
    expect(aiBudgetMessage(DEC)).toBe("AI features are paused for the rest of the month. Please try again after 1 January.");
    expect(aiBudgetMessage(new Date("2026-01-31T23:59:59Z"))).toContain("1 February.");
  });

  it("throws AiBudgetError when every configured provider is over cap", async () => {
    process.env.GEMINI_API_KEY = "g";
    process.env.GROQ_API_KEY = "q";
    mockGetMonthSpend.mockResolvedValue({ costMicroUsd: 999_000_000, requests: 1 });
    const err = await enforceAiBudget("rag", DEC).catch((e) => e);
    expect(err).toBeInstanceOf(AiBudgetError);
    expect(err.code).toBe("AI_BUDGET_REACHED");
    expect(err.message).toBe("AI features are paused for the rest of the month. Please try again after 1 January.");
    expect(err.resetsAt.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("passes when one provider is under cap", async () => {
    process.env.GEMINI_API_KEY = "g";
    process.env.GROQ_API_KEY = "q";
    mockGetMonthSpend.mockImplementation(async (p: string) => ({ costMicroUsd: p === "gemini" ? 999_000_000 : 0, requests: 0 }));
    await expect(enforceAiBudget("interview", DEC)).resolves.toBeUndefined();
    expect(await getProviderAvailability("interview", DEC)).toEqual({ gemini: false, groq: true });
  });

  it("ignores providers without an API key", async () => {
    process.env.GROQ_API_KEY = "q";
    mockGetMonthSpend.mockImplementation(async (p: string) => ({ costMicroUsd: p === "gemini" ? 999_000_000 : 0, requests: 0 }));
    await expect(enforceAiBudget("cv", DEC)).resolves.toBeUndefined();
    expect(await getProviderAvailability("cv", DEC)).toEqual({ groq: true });
  });

  it("does nothing when no provider is configured", async () => {
    await expect(enforceAiBudget("rag", DEC)).resolves.toBeUndefined();
  });

  it("audio needs OpenAI", async () => {
    process.env.OPENAI_API_KEY = "o";
    process.env.AI_BUDGET_OPENAI_USD = "off";
    await expect(enforceAiBudget("audio", DEC)).rejects.toBeInstanceOf(AiBudgetError);
  });
});
