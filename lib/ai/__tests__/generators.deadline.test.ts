/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockConfig = {
  weakScoreThreshold: 6,
  gemini: { apiKey: "g-key", model: "gem", temperature: 0.2 },
  groq: { apiKey: "q-key", model: "llama", temperature: 0.2, baseUrl: "http://groq" },
};
jest.mock("@/lib/rag/config", () => ({ get ragConfig() { return mockConfig; } }));
jest.mock("@/lib/interview/config", () => ({ get interviewConfig() { return mockConfig; } }));
const mockCreate = jest.fn();
jest.mock("openai", () => ({
  __esModule: true,
  default: class {
    chat = { completions: { create: (...a: unknown[]) => mockCreate(...a) } };
  },
}));
jest.mock("@/lib/ai/budget", () => ({
  AiBudgetError: class AiBudgetError extends Error {},
  isProviderOverCap: jest.fn().mockResolvedValue(false),
}));
const mockRecord = jest.fn();
jest.mock("@/lib/ai/spend", () => ({ recordTokenSpend: (...a: unknown[]) => mockRecord(...a) }));

import { scorePracticeAnswer } from "@/lib/dailyPractice/scorer";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { generateLearningInsights } from "@/lib/interview/insightsGenerator";
import { generateRevisionTip } from "@/lib/interview/revisionTipGenerator";
import { generateJsonText } from "@/lib/jobReady/llm";
import { generateAnswer } from "@/lib/rag/generator";
import { CHAT_PRIMARY_MS, aiDeadline, type AiCallOptions } from "../deadline";

const turnInput = { resumeText: "", skills: [], role: "Dev", difficulty: "easy" as const, turns: [] };
const REPORT = '{"type":"feedback","summary":"s","strengths":[],"improvements":[],"score":7}';

type Case = [name: string, primaryMs: number, reply: string, call: (o?: AiCallOptions) => Promise<unknown>];
const CASES: Case[] = [
  ["notes chat", 25_000, "answer", (o) => generateAnswer("q", [], [], o && { ...o, primaryMs: CHAT_PRIMARY_MS })],
  ["CV and job match", 30_000, '{"a":1}', (o) => generateJsonText("sys", "user", o)],
  ["learning plan", 30_000, '{"overallSummary":"s","topics":[]}', (o) => generateLearningInsights([], [], o)],
  ["revision tip", 30_000, "a tip", (o) => generateRevisionTip({ topic: "t", weakAnswers: [] }, o)],
  ["daily practice", 30_000, REPORT, (o) => scorePracticeAnswer({ question: "q", answer: "a", topic: "t" }, o)],
  ["interview question", 30_000, '{"type":"question","question":"Q?"}', (o) => generateInterviewTurn(turnInput, false, o)],
];

const never = () => new Promise<never>(() => {});
const geminiOk = (text: string) => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
});
const fetchMock = jest.fn();

/** Starts the call and tells how and when it ended, in ms from now. */
function track(call: () => Promise<unknown>) {
  const from = Date.now();
  const state: { ended?: number; ok?: boolean } = {};
  call().then(
    () => Object.assign(state, { ok: true, ended: Date.now() - from }),
    () => Object.assign(state, { ok: false, ended: Date.now() - from })
  );
  return state;
}

beforeEach(() => {
  jest.useFakeTimers();
  [mockCreate, mockRecord, fetchMock].forEach((m) => m.mockReset());
  mockConfig.groq.apiKey = "q-key";
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => jest.useRealTimers());

describe.each(CASES)("%s", (_name, primaryMs, reply, call) => {
  it.each([
    ["never answers", never],
    ["stops in the middle of its reply", async () => ({ ok: true, status: 200, text: never })],
  ])("uses the backup's answer when the main service %s", async (_case, stall) => {
    fetchMock.mockImplementation(stall);
    mockCreate.mockResolvedValue({ choices: [{ message: { content: reply } }] });
    const state = track(() => call({ deadlineAt: aiDeadline(Date.now()) }));
    await jest.advanceTimersByTimeAsync(primaryMs - 1);
    expect(mockCreate).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(state).toEqual({ ok: true, ended: primaryMs });
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(mockRecord.mock.calls.map(([args]) => args.provider)).toEqual(["groq"]);
  });

  it.each([
    ["45 seconds after an early start", 0, 45_000],
    ["52 seconds after the request for a late start", 20_000, 32_000],
  ])("fails %s when both services stall", async (_case, elapsed, endsAt) => {
    fetchMock.mockImplementation(never);
    mockCreate.mockImplementation(never);
    const state = track(() => call({ deadlineAt: aiDeadline(Date.now() - elapsed) }));
    await jest.advanceTimersByTimeAsync(endsAt - 1);
    expect(state).toEqual({});
    await jest.advanceTimersByTimeAsync(1);
    expect(state).toEqual({ ok: false, ended: endsAt });
    expect(mockCreate.mock.calls[0][1].signal.aborted).toBe(true);
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("gives the main service the full 45 seconds without a backup", async () => {
    mockConfig.groq.apiKey = "";
    fetchMock.mockImplementation(never);
    const state = track(() => call({ deadlineAt: aiDeadline(Date.now()) }));
    await jest.advanceTimersByTimeAsync(44_999);
    expect(state).toEqual({});
    await jest.advanceTimersByTimeAsync(1);
    expect(state).toEqual({ ok: false, ended: 45_000 });
  });

  it("records an arrived reply once, also when recording outlasts the limit", async () => {
    fetchMock.mockResolvedValue(geminiOk(reply));
    mockRecord.mockImplementation(() => new Promise((done) => setTimeout(done, 1_000)));
    const state = track(() => call({ deadlineAt: Date.now() + 500 }));
    await jest.advanceTimersByTimeAsync(1_000);
    expect(state).toEqual({ ok: true, ended: 1_000 });
    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
