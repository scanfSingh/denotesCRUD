/** @jest-environment node */
const mockIsAdmin = jest.fn();
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: () => mockIsAdmin() }));
const mockIncrement = jest.fn();
jest.mock("../store", () => ({ incrementUsage: (...a: unknown[]) => mockIncrement(...a) }));

import {
  AiLimitError,
  aiLimitActionResult,
  aiLimitMessage,
  enforceAiLimit,
  nextUtcMidnight,
} from "../guard";
import { aiLimitResponse } from "../response";
import { AI_FEATURES, AI_FEATURE_LABELS } from "../config";

const counts = new Map<string, number>();
beforeEach(() => {
  jest.clearAllMocks();
  counts.clear();
  mockIsAdmin.mockResolvedValue(false);
  process.env.AI_LIMIT_RAG_PER_DAY = "3";
  mockIncrement.mockImplementation(async (u: string, f: string, day: string) => {
    const k = `${u}|${f}|${day}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
    return counts.get(k);
  });
});
afterEach(() => {
  delete process.env.AI_LIMIT_RAG_PER_DAY;
});

const DAY1 = new Date("2026-03-01T10:00:00.000Z");
const DAY2 = new Date("2026-03-02T00:00:01.000Z");

describe("enforceAiLimit", () => {
  it("allows N calls, refuses N+1, and starts fresh the next UTC day", async () => {
    for (let i = 1; i <= 3; i++) {
      await expect(enforceAiLimit("u1", "rag", DAY1)).resolves.toEqual({ limit: 3, used: i, remaining: 3 - i });
    }
    const err = await enforceAiLimit("u1", "rag", DAY1).catch((e) => e);
    expect(err).toBeInstanceOf(AiLimitError);
    expect(err.resetsAt.toISOString()).toBe("2026-03-02T00:00:00.000Z");
    expect(mockIncrement).toHaveBeenLastCalledWith("u1", "rag", "2026-03-01", err.resetsAt);

    await expect(enforceAiLimit("u1", "rag", DAY2)).resolves.toMatchObject({ used: 1 });
    expect(mockIncrement).toHaveBeenLastCalledWith("u1", "rag", "2026-03-02", expect.any(Date));
  });

  it("never limits admins and creates no counter", async () => {
    mockIsAdmin.mockResolvedValue(true);
    for (let i = 0; i < 10; i++) await expect(enforceAiLimit("a", "rag", DAY1)).resolves.toEqual({ exempt: true });
    expect(mockIncrement).not.toHaveBeenCalled();
  });

  it("fails closed when the counter store fails", async () => {
    mockIncrement.mockRejectedValue(new Error("mongo down"));
    await expect(enforceAiLimit("u1", "rag", DAY1)).rejects.toThrow("mongo down");
  });
});

describe("responses", () => {
  it("nextUtcMidnight is the next 00:00 UTC", () => {
    expect(nextUtcMidnight(new Date("2026-12-31T23:59:59.000Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it.each(AI_FEATURES)("message for %s", (feature) => {
    expect(aiLimitMessage(feature)).toBe(
      `You've reached today's limit for ${AI_FEATURE_LABELS[feature]}. It resets at 00:00 UTC.`
    );
  });

  it("aiLimitResponse is a 429 with body and Retry-After", async () => {
    const err = new AiLimitError("rag", 3, nextUtcMidnight(new Date()));
    const res = aiLimitResponse(err);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await res.json()).toEqual({
      error: aiLimitMessage("rag"),
      code: "AI_LIMIT_REACHED",
      feature: "rag",
      resetsAt: err.resetsAt.toISOString(),
    });
  });

  it("aiLimitActionResult returns the typed failure", () => {
    expect(aiLimitActionResult(new AiLimitError("cv", 1, new Date()))).toEqual({
      success: false,
      error: aiLimitMessage("cv"),
      code: "AI_LIMIT_REACHED",
    });
  });
});
