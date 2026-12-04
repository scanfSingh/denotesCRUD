/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/rag/pipeline", () => ({ chat: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiUse: jest.fn() };
});

import { NextRequest } from "next/server";
import { chat } from "@/lib/rag/pipeline";
import { AiLimitError, aiLimitMessage, enforceAiUse } from "@/lib/aiLimits/guard";
import { POST } from "../route";
import { AiBudgetError } from "@/lib/ai/budget";

const req = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "u1" } });
});

it("returns 429 (not 503) and does not call chat when the limit is reached", async () => {
  (enforceAiUse as jest.Mock).mockRejectedValue(new AiLimitError("rag", 50, new Date(Date.now() + 1000)));
  const res = await POST(req({ message: "hello" }));
  expect(res.status).toBe(429);
  expect(res.headers.get("Retry-After")).toBeTruthy();
  expect(await res.json()).toMatchObject({ error: aiLimitMessage("rag"), code: "AI_LIMIT_REACHED", feature: "rag" });
  expect(chat).not.toHaveBeenCalled();
});

it("does not count an invalid request", async () => {
  const res = await POST(req({ message: "  " }));
  expect(res.status).toBe(400);
  expect(enforceAiUse).not.toHaveBeenCalled();
});

it("answers normally when allowed", async () => {
  (enforceAiUse as jest.Mock).mockResolvedValue({ limit: 50, used: 1, remaining: 49 });
  (chat as jest.Mock).mockResolvedValue({ answer: "hi", sources: [] });
  const res = await POST(req({ message: "hello", sessionId: "s" }));
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ answer: "hi" });
  expect(enforceAiUse).toHaveBeenCalledWith("u1", "rag");
});

it("returns 503 AI_BUDGET_REACHED with Retry-After and does not call chat when the budget is reached", async () => {
  (enforceAiUse as jest.Mock).mockRejectedValue(new AiBudgetError(new Date("2026-12-04T10:00:00Z")));
  const res = await POST(req({ message: "hello" }));
  expect(res.status).toBe(503);
  expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect(await res.json()).toEqual({
    error: "AI features are paused for the rest of the month. Please try again after 1 January.",
    code: "AI_BUDGET_REACHED",
  });
  expect(chat).not.toHaveBeenCalled();
});

it("validates input before the preflight (an invalid request never reaches the budget check)", async () => {
  await POST(req({ message: "" }));
  expect(enforceAiUse).not.toHaveBeenCalled();
});
