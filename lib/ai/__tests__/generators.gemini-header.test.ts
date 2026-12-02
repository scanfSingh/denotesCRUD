/** @jest-environment node */
const KEY = "AIzaSyTESTKEY-1234567890abcdef";

jest.mock("@/lib/rag/config", () => ({
  ragConfig: {
    gemini: { apiKey: "AIzaSyTESTKEY-1234567890abcdef", model: "gemini-test", temperature: 0.2 },
    groq: { apiKey: "", model: "g", baseUrl: "http://x", temperature: 0.2 },
  },
}));
const mockLogError = jest.fn();
const mockLogWarn = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: (...a: unknown[]) => mockLogWarn(...a),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("openai", () => ({ __esModule: true, default: jest.fn() }));

import { generateAnswer } from "@/lib/rag/generator";
import { generateJsonText } from "@/lib/jobReady/llm";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { generateLearningInsights } from "@/lib/interview/insightsGenerator";
import { generateRevisionTip } from "@/lib/interview/revisionTipGenerator";

const okBody = (text: string) =>
  JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] });

const CASES: Array<[string, () => Promise<unknown>, string]> = [
  ["rag generator", () => generateAnswer("q", []), "an answer"],
  ["jobReady llm", () => generateJsonText("sys", "user"), "{}"],
  [
    "interview generator",
    () =>
      generateInterviewTurn(
        { resumeText: "r", skills: [], role: "dev", difficulty: "easy", turns: [] },
        false
      ),
    '{"type":"question","question":"Q?"}',
  ],
  ["insights generator", () => generateLearningInsights([]), '{"overallSummary":"s","topics":[]}'],
  [
    "revision tip generator",
    () => generateRevisionTip({ topic: "t", weakAnswers: [] }),
    "a tip",
  ],
];

const fetchMock = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe.each(CASES)("%s", (_name, call, reply) => {
  it("sends the key in x-goog-api-key and never in the URL", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => okBody(reply) });
    await call();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).not.toContain("key=");
    expect(String(url)).not.toContain(KEY);
    expect(init.headers["x-goog-api-key"]).toBe(KEY);
  });

  it("never leaks the key in errors or logs when Gemini echoes it", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => `bad request for key ${KEY}`,
    });
    const err = await call().catch((e) => e);
    const logged = JSON.stringify([...mockLogError.mock.calls, ...mockLogWarn.mock.calls].map((c) =>
      c.map((x: unknown) => (x instanceof Error ? x.message : x))
    ));
    expect(String(err instanceof Error ? err.message : err)).not.toContain(KEY);
    expect(logged).not.toContain(KEY);
  });
});
