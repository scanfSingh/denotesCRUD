/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
const mockTranscribe = jest.fn();
const mockChat = jest.fn();
jest.mock("openai", () => ({
  __esModule: true,
  default: function () {
    return { audio: { transcriptions: { create: mockTranscribe } }, chat: { completions: { create: mockChat } } };
  },
  toFile: async (buf: Buffer, name: string) => ({ name, size: buf.length }),
}));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiUse: jest.fn() };
});
const mockUpdateOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({
      db: () => ({ collection: () => ({ updateOne: (...a: unknown[]) => mockUpdateOne(...a), createIndex: jest.fn() }) }),
    }),
  },
}));

import { NextRequest } from "next/server";
import { AiBudgetError } from "@/lib/ai/budget";
import { enforceAiUse } from "@/lib/aiLimits/guard";
import { resetAiSpendIndexesForTests } from "@/lib/ai/spend";
import { POST as processRoute } from "../process/route";
import { POST as transcribeRoute } from "../transcribe/route";

const enforce = enforceAiUse as jest.Mock;

function audioReq(opts: { bytes?: number; duration?: string } = {}) {
  const fd = new FormData();
  fd.set("audio", new File([new Uint8Array(opts.bytes ?? 60_000)], "a.webm", { type: "audio/webm" }));
  if (opts.duration !== undefined) fd.set("durationSeconds", opts.duration);
  return { headers: new Headers(), formData: async () => fd } as unknown as NextRequest;
}
const jsonReq = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest;
const inc = () => mockUpdateOne.mock.calls[0][1].$inc;

beforeEach(() => {
  jest.clearAllMocks();
  resetAiSpendIndexesForTests();
  mockAuth.mockResolvedValue({ user: { id: "u1" } });
  enforce.mockResolvedValue({ limit: 30, used: 1, remaining: 29 });
  mockUpdateOne.mockResolvedValue({});
  process.env.OPENAI_API_KEY = "sk-test-key";
});

describe("POST /api/audio/transcribe spend", () => {
  it("records per-minute spend for the primary model using the form duration", async () => {
    mockTranscribe.mockResolvedValue({ text: "hello" });
    const res = await transcribeRoute(audioReq({ duration: "60" }));
    expect(res.status).toBe(200);
    expect(mockUpdateOne.mock.calls[0][0]).toMatchObject({ provider: "openai" });
    expect(inc().costMicroUsd).toBe(3000);
    expect(inc()["methods.duration"]).toBe(1);
  });

  it("prices the whisper-1 fallback when the primary model is not found", async () => {
    mockTranscribe.mockRejectedValueOnce({ status: 404 }).mockResolvedValueOnce({ text: "ok" });
    await transcribeRoute(audioReq({ duration: "60" }));
    expect(mockUpdateOne).toHaveBeenCalledTimes(1);
    expect(inc().costMicroUsd).toBe(6000);
  });

  it("estimates from bytes without a duration", async () => {
    mockTranscribe.mockResolvedValue({ text: "hello" });
    await transcribeRoute(audioReq({ bytes: 60_000 }));
    expect(inc().audioSeconds).toBe(30);
    expect(inc()["methods.estimated-bytes"]).toBe(1);
  });

  it("records nothing when OpenAI fails", async () => {
    mockTranscribe.mockRejectedValue({ status: 500 });
    const res = await transcribeRoute(audioReq({ duration: "10" }));
    expect(res.status).toBe(500);
    expect(mockUpdateOne).not.toHaveBeenCalled();
  });

  it("still returns the transcription when metering fails", async () => {
    mockTranscribe.mockResolvedValue({ text: "hello" });
    mockUpdateOne.mockRejectedValue(new Error("mongo down"));
    const res = await transcribeRoute(audioReq({ duration: "10" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ transcription: "hello" });
  });

  it("returns 503 AI_BUDGET_REACHED without calling OpenAI when the budget is reached", async () => {
    enforce.mockRejectedValue(new AiBudgetError(new Date("2026-12-04T10:00:00Z")));
    const res = await transcribeRoute(audioReq());
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect(await res.json()).toMatchObject({ code: "AI_BUDGET_REACHED" });
    expect(mockTranscribe).not.toHaveBeenCalled();
  });
});

describe("POST /api/audio/process spend", () => {
  const completion = (usage?: unknown) => ({
    choices: [{ message: { content: '{"title":"T","content":"C","summary":"S"}' } }],
    usage,
  });

  it("records gpt-4o-mini spend from completion.usage", async () => {
    mockChat.mockResolvedValue(completion({ prompt_tokens: 1000, completion_tokens: 1000 }));
    const res = await processRoute(jsonReq({ transcription: "hello world" }));
    expect((await res.json()).aiProcessed).toBe(true);
    expect(mockUpdateOne.mock.calls[0][0]).toMatchObject({ provider: "openai" });
    expect(inc().costMicroUsd).toBe(750);
    expect(inc()["methods.reported"]).toBe(1);
  });

  it("estimates from text when usage is missing", async () => {
    mockChat.mockResolvedValue(completion());
    await processRoute(jsonReq({ transcription: "hello world" }));
    expect(inc()["methods.estimated-text"]).toBe(1);
  });

  it("records nothing when the OpenAI call fails (basic note fallback)", async () => {
    mockChat.mockRejectedValue(Object.assign(new Error("quota"), { status: 429 }));
    const res = await processRoute(jsonReq({ transcription: "hello world" }));
    expect((await res.json()).aiProcessed).toBe(false);
    expect(mockUpdateOne).not.toHaveBeenCalled();
  });

  it("still returns the AI note when metering fails", async () => {
    mockChat.mockResolvedValue(completion({ prompt_tokens: 1, completion_tokens: 1 }));
    mockUpdateOne.mockRejectedValue(new Error("mongo down"));
    const res = await processRoute(jsonReq({ transcription: "hello world" }));
    expect(res.status).toBe(200);
    expect((await res.json()).aiProcessed).toBe(true);
  });

  it("returns 503 AI_BUDGET_REACHED (not swallowed by the OpenAI fallback)", async () => {
    enforce.mockRejectedValue(new AiBudgetError(new Date("2026-12-04T10:00:00Z")));
    const res = await processRoute(jsonReq({ transcription: "hello world" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "AI_BUDGET_REACHED" });
    expect(mockChat).not.toHaveBeenCalled();
  });
});
