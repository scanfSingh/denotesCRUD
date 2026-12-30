/** @jest-environment node */
const mockUpdateOne = jest.fn();
const mockCreateIndex = jest.fn();
const mockFind = jest.fn();
const mockFindOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({
      db: () => ({
        collection: () => ({
          updateOne: (...a: unknown[]) => mockUpdateOne(...a),
          createIndex: (...a: unknown[]) => mockCreateIndex(...a),
          find: (...a: unknown[]) => ({ toArray: async () => mockFind(...a) }),
          findOne: (...a: unknown[]) => mockFindOne(...a),
        }),
      }),
    }),
  },
}));
const mockLoggerError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logger: { error: (...a: unknown[]) => mockLoggerError(...a), warn: jest.fn(), info: jest.fn() },
}));

import {
  estimateTokens,
  getMonthSpend,
  getMonthSpendSummary,
  monthKey,
  previousMonthKey,
  readUsage,
  recordTokenSpend,
  recordTranscriptionSpend,
  resetAiSpendIndexesForTests,
} from "../spend";

const NOW = new Date("2026-12-04T10:00:00Z");

beforeEach(() => {
  jest.clearAllMocks();
  resetAiSpendIndexesForTests();
  mockUpdateOne.mockResolvedValue({});
  mockCreateIndex.mockResolvedValue("ok");
});

const lastUpdate = () => mockUpdateOne.mock.calls[mockUpdateOne.mock.calls.length - 1];

describe("month keys", () => {
  it("uses UTC YYYY-MM", () => {
    expect(monthKey(new Date("2026-12-31T23:59:59Z"))).toBe("2026-12");
    expect(previousMonthKey(new Date("2027-01-01T00:00:00Z"))).toBe("2026-12");
  });
});

describe("recordTokenSpend", () => {
  it("records gemini spend with $inc, counting thoughts tokens as output", async () => {
    await recordTokenSpend({
      provider: "gemini",
      model: "gemini-3.6-flash",
      usage: { promptTokenCount: 1000, candidatesTokenCount: 400, thoughtsTokenCount: 600 },
      now: NOW,
    });
    const [filter, update, opts] = lastUpdate();
    expect(filter).toEqual({ provider: "gemini", month: "2026-12" });
    expect(opts).toEqual({ upsert: true });
    // 1000 * 0.75 + 1000 * 3.75 = 4500 / 1M USD = 4500 micro-USD
    expect(update.$inc).toMatchObject({
      costMicroUsd: 4500,
      requests: 1,
      inputTokens: 1000,
      outputTokens: 1000,
      "methods.reported": 1,
    });
  });

  it("records groq spend from usage.prompt_tokens/completion_tokens", async () => {
    await recordTokenSpend({
      provider: "groq",
      model: "openai/gpt-oss-120b",
      usage: { prompt_tokens: 2000, completion_tokens: 1000 },
      now: NOW,
    });
    const [filter, update] = lastUpdate();
    expect(filter).toEqual({ provider: "groq", month: "2026-12" });
    expect(update.$inc.costMicroUsd).toBe(900); // 2000*0.15 + 1000*0.6
    expect(update.$inc["methods.reported"]).toBe(1);
  });

  it("estimates from text length when usage is missing", async () => {
    await recordTokenSpend({
      provider: "openai",
      model: "gpt-4o-mini",
      usage: undefined,
      inputText: "a".repeat(401),
      outputText: "b".repeat(8),
      now: NOW,
    });
    const [, update] = lastUpdate();
    expect(update.$inc.inputTokens).toBe(101);
    expect(update.$inc.outputTokens).toBe(2);
    expect(update.$inc["methods.estimated-text"]).toBe(1);
  });

  it("treats malformed usage as missing", async () => {
    await recordTokenSpend({ provider: "groq", model: "m", usage: { prompt_tokens: "x" }, inputText: "abcd", now: NOW });
    expect(lastUpdate()[1].$inc["methods.estimated-text"]).toBe(1);
  });

  it("never throws when Mongo fails, and logs", async () => {
    mockUpdateOne.mockRejectedValue(new Error("mongo down"));
    await expect(recordTokenSpend({ provider: "gemini", model: "m", usage: {}, now: NOW })).resolves.toBeUndefined();
    expect(mockLoggerError).toHaveBeenCalled();
  });

  it("retries once on a duplicate-key race", async () => {
    mockUpdateOne.mockRejectedValueOnce({ code: 11000 }).mockResolvedValueOnce({});
    await recordTokenSpend({ provider: "gemini", model: "m", usage: { promptTokenCount: 1 }, now: NOW });
    expect(mockUpdateOne).toHaveBeenCalledTimes(2);
    expect(mockLoggerError).not.toHaveBeenCalled();
  });

  it("creates the unique index once", async () => {
    await recordTokenSpend({ provider: "gemini", model: "m", usage: { promptTokenCount: 1 }, now: NOW });
    await recordTokenSpend({ provider: "gemini", model: "m", usage: { promptTokenCount: 1 }, now: NOW });
    expect(mockCreateIndex).toHaveBeenCalledTimes(1);
    expect(mockCreateIndex).toHaveBeenCalledWith({ provider: 1, month: 1 }, { unique: true });
  });
});

describe("recordTranscriptionSpend", () => {
  it("uses the given duration", async () => {
    await recordTranscriptionSpend({ model: "gpt-4o-mini-transcribe", durationSeconds: 60, bytes: 1, now: NOW });
    const [filter, update] = lastUpdate();
    expect(filter).toEqual({ provider: "openai", month: "2026-12" });
    expect(update.$inc.costMicroUsd).toBe(3000);
    expect(update.$inc.audioSeconds).toBe(60);
    expect(update.$inc["methods.duration"]).toBe(1);
  });

  it("prices the whisper-1 fallback per minute", async () => {
    await recordTranscriptionSpend({ model: "whisper-1", durationSeconds: 60, bytes: 1, now: NOW });
    expect(lastUpdate()[1].$inc.costMicroUsd).toBe(6000);
  });

  it("estimates seconds from bytes (bytes/2000) when no duration", async () => {
    await recordTranscriptionSpend({ model: "whisper-1", bytes: 60_000, now: NOW });
    const [, update] = lastUpdate();
    expect(update.$inc.audioSeconds).toBe(30);
    expect(update.$inc["methods.estimated-bytes"]).toBe(1);
  });

  it("caps estimated seconds at 300", async () => {
    await recordTranscriptionSpend({ model: "whisper-1", bytes: 4 * 1024 * 1024, now: NOW });
    expect(lastUpdate()[1].$inc.audioSeconds).toBe(300);
  });

  it.each([
    ["the reported length when it is larger", 60, 200_000, 60, "duration"],
    ["the reported length on a tie", 50, 200_000, 50, "duration"],
    ["the file size estimate when it is larger", 10, 200_000, 50, "estimated-bytes"],
    ["at most 300 seconds for a long reported length", 900, 1, 300, "duration"],
    ["at most 300 seconds for a large file", 10, 4 * 1024 * 1024, 300, "estimated-bytes"],
  ])("uses %s", async (_name, durationSeconds, bytes, seconds, method) => {
    await recordTranscriptionSpend({ model: "whisper-1", durationSeconds, bytes, now: NOW });
    const [, update] = lastUpdate();
    expect(update.$inc.audioSeconds).toBe(seconds);
    expect(update.$inc[`methods.${method}`]).toBe(1);
  });

  it("never throws", async () => {
    mockUpdateOne.mockRejectedValue(new Error("down"));
    await expect(recordTranscriptionSpend({ model: "whisper-1", bytes: 1, now: NOW })).resolves.toBeUndefined();
  });
});

describe("helpers and reads", () => {
  it("estimateTokens is ceil(chars/4)", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abcde")).toBe(2);
    expect(estimateTokens(undefined)).toBe(0);
  });

  it("readUsage normalizes both shapes", () => {
    expect(readUsage("gemini", { promptTokenCount: 5, candidatesTokenCount: 2, thoughtsTokenCount: 3 })).toEqual({
      input: 5,
      output: 5,
    });
    expect(readUsage("groq", { prompt_tokens: 5, completion_tokens: 2 })).toEqual({ input: 5, output: 2 });
    expect(readUsage("groq", null)).toBeUndefined();
    expect(readUsage("gemini", {})).toBeUndefined();
  });

  it("getMonthSpend returns 0 without a doc", async () => {
    mockFindOne.mockResolvedValue(null);
    await expect(getMonthSpend("groq", NOW)).resolves.toEqual({ costMicroUsd: 0, requests: 0 });
    expect(mockFindOne).toHaveBeenCalledWith({ provider: "groq", month: "2026-12" });
  });

  it("getMonthSpendSummary returns current and last month", async () => {
    mockFind.mockReturnValue([
      { provider: "gemini", month: "2026-12", costMicroUsd: 2_000_000, requests: 4 },
      { provider: "gemini", month: "2026-11", costMicroUsd: 5_000_000, requests: 9 },
    ]);
    const res = await getMonthSpendSummary(["gemini", "groq"], NOW);
    expect(res).toEqual([
      { provider: "gemini", costMicroUsd: 2_000_000, requests: 4, lastMonthMicroUsd: 5_000_000 },
      { provider: "groq", costMicroUsd: 0, requests: 0, lastMonthMicroUsd: 0 },
    ]);
  });
});
