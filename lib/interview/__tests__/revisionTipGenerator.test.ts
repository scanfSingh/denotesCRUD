jest.mock("@/lib/ai/budget", () => ({
  AiBudgetError: class AiBudgetError extends Error {},
  isProviderOverCap: jest.fn().mockResolvedValue(false),
}));
jest.mock("@/lib/ai/spend", () => ({ recordTokenSpend: jest.fn().mockResolvedValue(undefined) }));
const create = jest.fn();
jest.mock("../config", () => ({
  interviewConfig: {
    gemini: { apiKey: "gk", model: "m", temperature: 0.2 },
    groq: { apiKey: "qk", model: "g", baseUrl: "http://x", temperature: 0.2 },
  },
}));
jest.mock("openai", () => jest.fn().mockImplementation(() => ({ chat: { completions: { create } } })));

import { generateRevisionTip } from "../revisionTipGenerator";

const input = { topic: "React", weakAnswers: [{ question: "Q", answer: "A", score: 3 }] };

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("generateRevisionTip", () => {
  it("returns the Gemini text", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: " Revise hooks. " }] } }] }),
    }) as unknown as typeof fetch;
    await expect(generateRevisionTip(input)).resolves.toBe("Revise hooks.");
    expect(create).not.toHaveBeenCalled();
  });

  it("falls back to Groq on a Gemini quota error", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 429, text: async () => "RESOURCE_EXHAUSTED" }) as unknown as typeof fetch;
    create.mockResolvedValue({ choices: [{ message: { content: "Groq tip" } }] });
    await expect(generateRevisionTip(input)).resolves.toBe("Groq tip");
  });

  it("throws a friendly error when both providers fail", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, text: async () => "boom" }) as unknown as typeof fetch;
    create.mockRejectedValue(new Error("down"));
    await expect(generateRevisionTip(input)).rejects.toThrow(/Could not reach Gemini or Groq/);
  });
});
