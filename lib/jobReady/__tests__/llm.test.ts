/** @jest-environment node */
jest.mock("@/lib/ai/budget", () => ({
  AiBudgetError: class AiBudgetError extends Error {},
  isProviderOverCap: jest.fn().mockResolvedValue(false),
}));
jest.mock("@/lib/ai/spend", () => ({ recordTokenSpend: jest.fn().mockResolvedValue(undefined) }));
const mockLogError = jest.fn();
const mockLogWarn = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: (...a: unknown[]) => mockLogWarn(...a),
}));
const groqCreate = jest.fn();
jest.mock("openai", () => ({
  __esModule: true,
  default: class {
    chat = { completions: { create: (...a: unknown[]) => groqCreate(...a) } };
  },
}));
jest.mock("@/lib/interview/config", () => ({
  interviewConfig: {
    gemini: { apiKey: "g-key", model: "gem", temperature: 0.2 },
    groq: { apiKey: "q-key", model: "llama", temperature: 0.2, baseUrl: "http://x" },
  },
}));

import { interviewConfig as cfg } from "@/lib/interview/config";
import { AiUnavailableError, generateJsonText } from "../llm";

const SECRET_CV = "SECRET-CV-TEXT-john@example.com";

function geminiOk(text: string) {
  return { ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) };
}

beforeEach(() => {
  jest.resetAllMocks();
  cfg.gemini.apiKey = "g-key";
  cfg.groq.apiKey = "q-key";
  global.fetch = jest.fn() as unknown as typeof fetch;
});

it("uses Gemini first", async () => {
  (global.fetch as jest.Mock).mockResolvedValue(geminiOk('{"a":1}'));
  expect(await generateJsonText("sys", "user")).toBe('{"a":1}');
  expect(groqCreate).not.toHaveBeenCalled();
});

it("falls back to Groq on a Gemini quota error with a warning, not an error", async () => {
  (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 429, text: async () => "RESOURCE_EXHAUSTED " + SECRET_CV });
  groqCreate.mockResolvedValue({ choices: [{ message: { content: '{"b":2}' } }] });
  expect(await generateJsonText("sys", SECRET_CV)).toBe('{"b":2}');
  expect(mockLogWarn).toHaveBeenCalledTimes(1);
  expect(mockLogError).not.toHaveBeenCalled();
});

it("throws AiUnavailableError when both fail, and never logs prompt or response content", async () => {
  (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 500, text: async () => "boom " + SECRET_CV });
  groqCreate.mockRejectedValue(new Error("groq down"));
  await expect(generateJsonText("sys", SECRET_CV)).rejects.toBeInstanceOf(AiUnavailableError);
  const logged = JSON.stringify([...mockLogError.mock.calls, ...mockLogWarn.mock.calls].map((c) => [String(c[1]), c[2]]));
  expect(logged).not.toContain("SECRET-CV-TEXT");
  expect(logged).not.toContain("john@example.com");
});

it("throws without calling anything when no provider is configured", async () => {
  cfg.gemini.apiKey = "";
  cfg.groq.apiKey = "";
  await expect(generateJsonText("s", "u")).rejects.toBeInstanceOf(AiUnavailableError);
  expect(global.fetch).not.toHaveBeenCalled();
});
