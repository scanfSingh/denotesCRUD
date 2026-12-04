/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/rag/config", () => ({
  ragConfig: {
    gemini: { apiKey: "g-key", model: "gemini-3.6-flash", temperature: 0.2 },
    groq: { apiKey: "q-key", model: "openai/gpt-oss-120b", temperature: 0.2, baseUrl: "http://groq" },
  },
}));
jest.mock("@/lib/interview/config", () => ({
  interviewConfig: {
    weakScoreThreshold: 6,
    gemini: { apiKey: "g-key", model: "gemini-3.6-flash", temperature: 0.2 },
    groq: { apiKey: "q-key", model: "openai/gpt-oss-120b", temperature: 0.2, baseUrl: "http://groq" },
  },
}));
const mockCreate = jest.fn();
jest.mock("openai", () => ({
  __esModule: true,
  default: class {
    chat = { completions: { create: (...a: unknown[]) => mockCreate(...a) } };
  },
}));
const mockOverCap = jest.fn();
jest.mock("@/lib/ai/budget", () => ({
  AiBudgetError: class AiBudgetError extends Error {},
  isProviderOverCap: (...a: unknown[]) => mockOverCap(...a),
}));
const mockRecord = jest.fn();
jest.mock("@/lib/ai/spend", () => ({ recordTokenSpend: (...a: unknown[]) => mockRecord(...a) }));

import { AiBudgetError } from "@/lib/ai/budget";
import { generateAnswer } from "@/lib/rag/generator";
import { generateJsonText } from "@/lib/jobReady/llm";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { generateLearningInsights } from "@/lib/interview/insightsGenerator";
import { generateRevisionTip } from "@/lib/interview/revisionTipGenerator";

const interviewInput = {
  resumeText: "r",
  skills: ["React"],
  role: "Dev",
  difficulty: "easy" as const,
  turns: [{ question: "Q1", answer: "A1" }],
};

const CASES: [string, string, () => Promise<unknown>][] = [
  ["rag generator", "the answer", () => generateAnswer("q", [], [])],
  ["jobReady llm", '{"a":1}', () => generateJsonText("sys", "user")],
  ["interview generator", '{"type":"question","question":"Next?"}', () => generateInterviewTurn(interviewInput, false)],
  ["insights generator", '{"overallSummary":"s","topics":[]}', () => generateLearningInsights([])],
  ["revision tip generator", "a tip", () => generateRevisionTip({ topic: "T", weakAnswers: [{ question: "Q", answer: "A", score: 2 }] })],
];

const GEMINI_USAGE = { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 2 };
const GROQ_USAGE = { prompt_tokens: 7, completion_tokens: 3 };

function geminiOk(text: string) {
  return { ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: GEMINI_USAGE }) };
}
const quota = { ok: false, status: 429, text: async () => "RESOURCE_EXHAUSTED" };

let fetchMock: jest.Mock;
beforeEach(() => {
  jest.clearAllMocks();
  mockOverCap.mockResolvedValue(false);
  mockRecord.mockResolvedValue(undefined);
  fetchMock = jest.fn();
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
});

describe.each(CASES)("%s", (_name, text, call) => {
  it("records gemini spend from usageMetadata after a successful call", async () => {
    fetchMock.mockResolvedValue(geminiOk(text));
    await call();
    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(mockRecord).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "gemini", model: "gemini-3.6-flash", usage: GEMINI_USAGE, outputText: text })
    );
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("records groq spend from completion.usage on the fallback path (and not for the failed Gemini call)", async () => {
    fetchMock.mockResolvedValue(quota);
    mockCreate.mockResolvedValue({ choices: [{ message: { content: text } }], usage: GROQ_USAGE });
    await call();
    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(mockRecord).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "groq", model: "openai/gpt-oss-120b", usage: GROQ_USAGE })
    );
  });

  it("records nothing when every provider call fails", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => "boom" });
    mockCreate.mockRejectedValue(new Error("groq down"));
    await expect(call()).rejects.toBeDefined();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("skips Gemini like a quota error when Gemini is over cap, and uses Groq", async () => {
    mockOverCap.mockImplementation(async (p: string) => p === "gemini");
    mockCreate.mockResolvedValue({ choices: [{ message: { content: text } }], usage: GROQ_USAGE });
    await call();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("uses Gemini and never calls Groq when only Groq is over cap", async () => {
    mockOverCap.mockImplementation(async (p: string) => p === "groq");
    fetchMock.mockResolvedValue(geminiOk(text));
    await call();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("throws AiBudgetError and calls neither provider when both are over cap", async () => {
    mockOverCap.mockResolvedValue(true);
    await expect(call()).rejects.toBeInstanceOf(AiBudgetError);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockRecord).not.toHaveBeenCalled();
  });
});
