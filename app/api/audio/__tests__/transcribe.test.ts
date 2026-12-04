/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
const mockCreate = jest.fn();
const mockCtor = jest.fn();
jest.mock("openai", () => ({
  __esModule: true,
  default: function (...a: unknown[]) {
    mockCtor(...a);
    return { audio: { transcriptions: { create: mockCreate } } };
  },
  toFile: async (buf: Buffer, name: string) => ({ name, size: buf.length }),
}));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiLimit: jest.fn() };
});

import { NextRequest } from "next/server";
import { AiLimitError, enforceAiLimit } from "@/lib/aiLimits/guard";
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS } from "@/lib/audio/limits";
import { POST } from "../transcribe/route";

const enforce = enforceAiLimit as jest.Mock;

function req(opts: { bytes?: number; duration?: string; noFile?: boolean; contentLength?: string } = {}) {
  const fd = new FormData();
  if (!opts.noFile) fd.set("audio", new File([new Uint8Array(opts.bytes ?? 10)], "secret-name.webm", { type: "audio/webm" }));
  if (opts.duration !== undefined) fd.set("durationSeconds", opts.duration);
  const headers = new Headers();
  if (opts.contentLength) headers.set("content-length", opts.contentLength);
  return { headers, formData: async () => fd } as unknown as NextRequest;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "u1" } });
  enforce.mockResolvedValue({ limit: 30, used: 1, remaining: 29 });
  process.env.OPENAI_API_KEY = "sk-test-key";
});

describe("POST /api/audio/transcribe", () => {
  it("401 when signed out", async () => {
    mockAuth.mockResolvedValue(null);
    expect((await POST(req())).status).toBe(401);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("400 with no file or an empty file", async () => {
    expect((await POST(req({ noFile: true }))).status).toBe(400);
    expect((await POST(req({ bytes: 0 }))).status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("transcribes with the primary model", async () => {
    mockCreate.mockResolvedValue({ text: "hello there" });
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ transcription: "hello there" });
    expect(mockCreate.mock.calls[0][0].model).toBe("gpt-4o-mini-transcribe");
  });

  it("checks the daily limit before calling OpenAI and returns 429 when blocked", async () => {
    enforce.mockRejectedValue(new AiLimitError("audio", 30, new Date(Date.now() + 1000)));
    const res = await POST(req());
    expect(res.status).toBe(429);
    expect(enforce).toHaveBeenCalledWith("u1", "audio");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("falls back to whisper-1 on model_not_found, but not on 429/500", async () => {
    mockCreate.mockRejectedValueOnce({ code: "model_not_found" }).mockResolvedValueOnce({ text: "ok" });
    expect((await POST(req())).status).toBe(200);
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(mockCreate.mock.calls[1][0].model).toBe("whisper-1");

    for (const status of [429, 500]) {
      mockCreate.mockClear();
      mockCreate.mockRejectedValue({ status });
      expect((await POST(req())).status).toBe(500);
      expect(mockCreate).toHaveBeenCalledTimes(1);
    }
  });

  it("413 for an oversize Content-Length or file, without limit check or OpenAI", async () => {
    expect((await POST(req({ contentLength: String(MAX_AUDIO_BYTES + 1) }))).status).toBe(413);
    expect((await POST(req({ bytes: MAX_AUDIO_BYTES + 1 }))).status).toBe(413);
    expect(enforce).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("enforces the declared duration cap", async () => {
    mockCreate.mockResolvedValue({ text: "ok" });
    expect((await POST(req({ duration: String(MAX_AUDIO_SECONDS + 1) }))).status).toBe(413);
    expect((await POST(req({ duration: String(MAX_AUDIO_SECONDS) }))).status).toBe(200);
    expect((await POST(req({ duration: "abc" }))).status).toBe(400);
  });

  it("503 without an API key and never constructs the client", async () => {
    delete process.env.OPENAI_API_KEY;
    const res = await POST(req());
    expect(res.status).toBe(503);
    expect(mockCtor).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns a generic error and logs no secrets, transcript or file name", async () => {
    mockCreate.mockRejectedValue(Object.assign(new Error("bad key sk-LEAK-123"), { status: 401 }));
    const res = await POST(req());
    expect(res.status).toBe(500);
    const body = JSON.stringify(await res.json());
    expect(body).not.toContain("LEAK");
    expect(body).toContain("Failed to transcribe audio");
    const logged = JSON.stringify(mockLogError.mock.calls);
    expect(logged).not.toContain("LEAK");
    expect(logged).not.toContain("secret-name");
    expect(logged).not.toContain("sk-test-key");
  });
});
