/** @jest-environment node */
const mockFindOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ findOne: (...a: unknown[]) => mockFindOne(...a) }) }) }) },
}));
const mockGetMonthSpend = jest.fn();
jest.mock("../spend", () => ({ getMonthSpend: (...a: unknown[]) => mockGetMonthSpend(...a) }));
jest.mock("@/lib/logger", () => ({ logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() } }));

import { getConfirmedProviders, getEffectiveCap, isProviderOverCap, resetBudgetCacheForTests } from "../budget";

const ENV = ["AI_BUDGET_GEMINI_USD", "AI_BUDGET_GROQ_USD", "GEMINI_API_KEY", "GROQ_API_KEY"];
const saved = ENV.map((k) => [k, process.env[k]] as const);
const usd = (n: number) => ({ costMicroUsd: n * 1_000_000, requests: 1 });
/** Month spend per provider; an Error rejects. */
const spend = (by: Record<string, unknown>) =>
  mockGetMonthSpend.mockImplementation(async (p: string) => {
    if (by[p] instanceof Error) throw by[p];
    return by[p] ?? usd(0);
  });

beforeEach(() => {
  jest.clearAllMocks();
  resetBudgetCacheForTests();
  ENV.forEach((k) => delete process.env[k]);
  process.env.GEMINI_API_KEY = "a";
  process.env.GROQ_API_KEY = "b";
  mockFindOne.mockReset().mockResolvedValue(null);
  spend({});
});
afterAll(() => saved.forEach(([k, v]) => (v === undefined ? delete process.env[k] : (process.env[k] = v))));

describe("getConfirmedProviders", () => {
  const down = new Error("db down");

  it("returns every provider under its cap, main service first", async () => {
    expect(await getConfirmedProviders("interview")).toEqual({ ok: true, providers: ["gemini", "groq"] });
  });

  it.each([
    ["the main service is over its cap", { gemini: usd(20) }, ["groq"]],
    ["the backup is over its cap", { groq: usd(5) }, ["gemini"]],
    ["the main spend cannot be read", { gemini: down }, ["groq"]],
    ["the main spend is not a number", { gemini: { costMicroUsd: NaN } }, ["groq"]],
  ])("uses only the other provider when %s", async (_name, by, providers) => {
    spend(by);
    expect(await getConfirmedProviders("interview")).toEqual({ ok: true, providers });
  });

  it.each([
    ["both are over", { gemini: usd(20), groq: usd(5) }, "over-cap"],
    ["one is over and one unreadable", { gemini: usd(20), groq: down }, "unreadable"],
    ["both are unreadable", { gemini: down, groq: { costMicroUsd: "12" } }, "unreadable"],
  ])("is not ok when %s", async (_name, by, reason) => {
    spend(by);
    expect(await getConfirmedProviders("interview")).toEqual({ ok: false, reason });
  });

  it("is not ok without keys, and ignores a provider without one", async () => {
    delete process.env.GEMINI_API_KEY;
    expect(await getConfirmedProviders("interview")).toEqual({ ok: true, providers: ["groq"] });
    delete process.env.GROQ_API_KEY;
    expect(await getConfirmedProviders("interview")).toEqual({ ok: false, reason: "none" });
  });

  it("counts a zero cap as over", async () => {
    process.env.AI_BUDGET_GEMINI_USD = "off";
    process.env.AI_BUDGET_GROQ_USD = "0";
    expect(await getConfirmedProviders("interview")).toEqual({ ok: false, reason: "over-cap" });
  });

  it("is unreadable when the admin caps cannot be read, while other callers keep the fallback", async () => {
    mockFindOne.mockRejectedValue(down);
    expect(await getConfirmedProviders("interview")).toEqual({ ok: false, reason: "unreadable" });
    expect(await getEffectiveCap("gemini")).toEqual({ cap: 20, source: "default" });
    spend({ gemini: down });
    expect(await isProviderOverCap("gemini")).toBe(false);
  });

  it("accepts cached caps for 60 seconds, not an older value after a failed read", async () => {
    const at = jest.spyOn(Date, "now").mockReturnValue(1_000_000);
    mockFindOne.mockResolvedValueOnce({ caps: { gemini: 3 } });
    await getEffectiveCap("gemini");
    mockFindOne.mockRejectedValue(down);
    at.mockReturnValue(1_059_999);
    expect((await getConfirmedProviders("interview")).ok).toBe(true);
    at.mockReturnValue(1_060_000);
    expect(await getConfirmedProviders("interview")).toEqual({ ok: false, reason: "unreadable" });
    at.mockRestore();
  });
});
