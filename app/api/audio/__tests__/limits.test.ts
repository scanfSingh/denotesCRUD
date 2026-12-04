/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
const mockCreate = jest.fn();
jest.mock("openai", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ chat: { completions: { create: mockCreate } } })),
  toFile: jest.fn(),
}));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiLimit: jest.fn() };
});

import { NextRequest } from "next/server";
import { AiLimitError, aiLimitMessage, enforceAiLimit } from "@/lib/aiLimits/guard";
import { POST as process_ } from "../process/route";
import { POST as transcribe } from "../transcribe/route";

const enforce = enforceAiLimit as jest.Mock;
const json = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest;
const blockedErr = () => new AiLimitError("audio", 30, new Date(Date.now() + 1000));

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "u1" } });
  process.env.OPENAI_API_KEY = "sk-test";
});

describe("POST /api/audio/process", () => {
  it("returns 429 on the OpenAI path and never calls OpenAI", async () => {
    enforce.mockRejectedValue(blockedErr());
    const res = await process_(json({ transcription: "hello world" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect(await res.json()).toMatchObject({ error: aiLimitMessage("audio"), code: "AI_LIMIT_REACHED", feature: "audio" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("does not limit the skipAI path", async () => {
    const res = await process_(json({ transcription: "hello world", skipAI: true }));
    expect(res.status).toBe(200);
    expect(enforce).not.toHaveBeenCalled();
  });

  it("calls OpenAI when allowed", async () => {
    enforce.mockResolvedValue({ limit: 30, used: 1, remaining: 29 });
    mockCreate.mockResolvedValue({ choices: [{ message: { content: '{"title":"T","content":"C","summary":"S"}' } }] });
    const res = await process_(json({ transcription: "hello world" }));
    expect((await res.json()).aiProcessed).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/audio/transcribe", () => {
  it("returns 429 before reading the audio or calling OpenAI", async () => {
    enforce.mockRejectedValue(blockedErr());
    const arrayBuffer = jest.fn();
    const file = Object.assign(new Blob(["x"]), { arrayBuffer });
    const req = {
      headers: new Headers(),
      formData: async () => ({ get: (k: string) => (k === "audio" ? file : null) }),
    } as unknown as NextRequest;
    const res = await transcribe(req);
    expect(res.status).toBe(429);
    expect(enforce).toHaveBeenCalledWith("u1", "audio");
    expect(arrayBuffer).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
