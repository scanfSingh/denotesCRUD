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
jest.mock("../config", () => ({
  ragConfig: {
    gemini: { apiKey: "g", model: "m", baseUrl: "http://gemini" },
    groq: { apiKey: "q", model: "m", baseUrl: "http://groq" },
  },
}));
const mockCreate = jest.fn();
jest.mock("openai", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ chat: { completions: { create: mockCreate } } })),
}));

import { generateAnswer } from "../generator";

describe("rag generator logging", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => "quota",
      json: async () => ({}),
    });
  });

  it("logs a gemini failure then a groq failure with providers and still throws", async () => {
    mockCreate.mockRejectedValue(new Error("groq down"));
    await expect(generateAnswer("q", [], [])).rejects.toThrow(/Could not reach Gemini or Groq/);
    const providers = [...mockLogWarn.mock.calls, ...mockLogError.mock.calls].map((c) => c[2]?.provider);
    expect(providers).toContain("gemini");
    expect(mockLogError.mock.calls.some((c) => c[2]?.provider === "groq")).toBe(true);
  });

  it("falls back to groq and returns its answer", async () => {
    mockCreate.mockResolvedValue({ choices: [{ message: { content: "hi" } }] });
    await expect(generateAnswer("q", [], [])).resolves.toBe("hi");
  });
});
