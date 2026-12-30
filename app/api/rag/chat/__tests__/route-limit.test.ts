/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
const mockGetFlags = jest.fn();
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockGetFlags() }));
jest.mock("@/lib/rag/pipeline", () => ({ chat: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiUse: jest.fn() };
});

import { NextRequest } from "next/server";
import { chat } from "@/lib/rag/pipeline";
import { AiLimitError, aiLimitMessage, enforceAiUse } from "@/lib/aiLimits/guard";
import { chatMessageTooLong, FEATURE_CHECK_FAILED, FEATURE_OFF } from "@/lib/ai/messages";
import { POST } from "../route";
import { AiBudgetError } from "@/lib/ai/budget";

const req = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "u1" } });
  mockGetFlags.mockResolvedValue({ ragChat: { enabled: true } });
});

it.each([
  ["404 when notes chat is off", 404, FEATURE_OFF["ragChat.enabled"], async () => ({ ragChat: { enabled: false } })],
  ["503 when the setting cannot be read", 503, FEATURE_CHECK_FAILED, async () => { throw new Error("down"); }],
])("answers %s, before the body, usage or the AI", async (_name, status, error, flags) => {
  mockGetFlags.mockImplementation(flags);
  const json = jest.fn();
  const res = await POST({ json } as unknown as NextRequest);
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ error });
  [json, enforceAiUse, chat].forEach((m) => expect(m).not.toHaveBeenCalled());
});

it("asks for a sign-in before it reads the setting", async () => {
  mockAuth.mockResolvedValue(null);
  expect((await POST(req({ message: "hello" }))).status).toBe(401);
  expect(mockGetFlags).not.toHaveBeenCalled();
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

describe("input limits", () => {
  const BAD_SESSION_ID = "'sessionId' must be a string of 1 to 100 characters";
  beforeEach(() => {
    (enforceAiUse as jest.Mock).mockResolvedValue({ limit: 50, used: 1, remaining: 49 });
    (chat as jest.Mock).mockResolvedValue({ answer: "hi", sources: [] });
  });

  it.each([
    ["a message over the limit", { message: ` ${"a".repeat(2_001)} ` }, 413, chatMessageTooLong(2_001)],
    ["a message that is a number", { message: 5 }, 400, "'message' is required"],
    ["a message that is an object", { message: { trim: 1 } }, 400, "'message' is required"],
    ["an empty session id", { message: "hello", sessionId: "" }, 400, BAD_SESSION_ID],
    ["a session id of 101 characters", { message: "hello", sessionId: "s".repeat(101) }, 400, BAD_SESSION_ID],
    ["a session id that is a number", { message: "hello", sessionId: 5 }, 400, BAD_SESSION_ID],
    ["a session id that is an object", { message: "hello", sessionId: { $ne: null } }, 400, BAD_SESSION_ID],
  ])("refuses %s before usage or the AI", async (_name, body, status, error) => {
    const res = await POST(req(body));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
    expect(enforceAiUse).not.toHaveBeenCalled();
    expect(chat).not.toHaveBeenCalled();
  });

  it.each([undefined, null])("starts a new conversation when the session id is %s", async (sessionId) => {
    const res = await POST(req({ message: "hello", sessionId }));
    expect(res.status).toBe(200);
    expect((await res.json()).sessionId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("accepts a message and a session id of exactly the limit", async () => {
    const [message, sessionId] = ["a".repeat(2_000), "s".repeat(100)];
    const res = await POST(req({ message: ` ${message} `, sessionId }));
    expect(res.status).toBe(200);
    expect(chat).toHaveBeenCalledWith("u1", sessionId, message, expect.anything());
  });
});
