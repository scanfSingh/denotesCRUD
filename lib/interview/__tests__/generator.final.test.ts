/** @jest-environment node */
const mockLogs = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogs(...a),
  logWarn: (...a: unknown[]) => mockLogs(...a),
}));
const mockOverCap = jest.fn();
jest.mock("@/lib/ai/budget", () => ({
  AiBudgetError: class AiBudgetError extends Error {},
  isProviderOverCap: (...a: unknown[]) => mockOverCap(...a),
}));
const mockRecord = jest.fn();
jest.mock("@/lib/ai/spend", () => ({ recordTokenSpend: (...a: unknown[]) => mockRecord(...a) }));
jest.mock("../config", () => ({
  interviewConfig: {
    gemini: { apiKey: "gk", model: "m", temperature: 0.2 },
    groq: { apiKey: "qk", model: "g", baseUrl: "http://x", temperature: 0.2 },
  },
}));
const mockCreate = jest.fn();
jest.mock("openai", () => ({
  __esModule: true,
  default: class {
    chat = { completions: { create: (...a: unknown[]) => mockCreate(...a) } };
  },
}));

import { generateAnswerFeedback, generateFinalReport, generateInterviewTurn } from "../generator";

const input = {
  resumeText: "r",
  skills: ["React"],
  role: "Dev",
  difficulty: "easy" as const,
  turns: [{ question: "Q1", answer: "A1" }],
};
const good = { type: "feedback", summary: "Solid.", strengths: ["a"], improvements: ["b"], score: 7 };
const geminiBody = (text: string) => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] });
const gemini = (text: string) => ({ ok: true, status: 200, text: async () => geminiBody(text) });
const groq = (text: string) => ({ choices: [{ message: { content: text } }], usage: {} });

let fetchMock: jest.Mock;
const run = (providers: ("gemini" | "groq")[] = ["gemini", "groq"], ms = 45_000) =>
  generateFinalReport(input, { providers, deadlineAt: Date.now() + ms });

beforeEach(() => {
  jest.clearAllMocks();
  mockOverCap.mockReset().mockResolvedValue(false);
  mockRecord.mockResolvedValue(undefined);
  mockCreate.mockReset().mockRejectedValue(new Error("backup down"));
  fetchMock = jest.fn().mockResolvedValue(gemini(JSON.stringify(good)));
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => jest.useRealTimers());

describe("usable reports", () => {
  it.each([
    ["score 1", { ...good, score: 1 }, 1],
    ["score 10", { ...good, score: 10 }, 10],
    ["a numeric string", { ...good, score: "7" }, 7],
    ["a fraction, unrounded", { ...good, score: 7.5 }, 7.5],
  ])("accepts %s", async (_name, reply, score) => {
    fetchMock.mockResolvedValue(gemini(JSON.stringify(reply)));
    expect(await run()).toMatchObject({ ok: true, report: { score, summary: "Solid." } });
  });

  it("accepts fenced JSON, keeps raw answer scores and drops items that are not text", async () => {
    const reply = { ...good, strengths: ["a", " ", 3, null], improvements: "none", answerScores: [{ turn: 1 }] };
    fetchMock.mockResolvedValue(gemini("```json\n" + JSON.stringify(reply) + "\n```"));
    expect(await run()).toEqual({
      ok: true,
      report: { summary: "Solid.", strengths: ["a"], improvements: [], score: 7, answerScores: [{ turn: 1 }] },
    });
  });

  it.each([
    ["not JSON", "Well done"],
    ["null", "null"],
    ["a question", JSON.stringify({ type: "question", question: "More?" })],
    ["a blank summary", JSON.stringify({ ...good, summary: " " })],
    ["a missing summary", JSON.stringify({ ...good, summary: undefined })],
    ["a summary that is not text", JSON.stringify({ ...good, summary: 5 })],
    ...[undefined, null, "", " ", true, 0, 11, "NaN", "0x7", [7]].map(
      (score) => [`score ${JSON.stringify(score)}`, JSON.stringify({ ...good, score })] as [string, string]
    ),
  ])("refuses %s", async (_name, text) => {
    fetchMock.mockResolvedValue(gemini(text));
    expect(await run(["gemini"])).toEqual({ ok: false, requestSent: true });
  });
});

describe("providers", () => {
  it.each([
    ["an unusable report", () => gemini("nope")],
    ["an empty reply", () => gemini("")],
    ["an error status", () => ({ ok: false, status: 500, text: async () => "SECRET-REPLY" })],
  ])("tries the backup after %s", async (_name, first) => {
    fetchMock.mockResolvedValue(first());
    mockCreate.mockResolvedValue(groq(JSON.stringify(good)));
    expect((await run()).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockLogs.mock.calls.map((c) => [String(c[1]), c[2]]))).not.toContain("SECRET-REPLY");
  });

  it("calls only the given providers and does not check the cap again", async () => {
    mockCreate.mockResolvedValue(groq(JSON.stringify(good)));
    expect((await run(["groq"])).ok).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(gemini("nope"));
    mockCreate.mockClear();
    expect((await run(["gemini"])).ok).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockOverCap).not.toHaveBeenCalled();
  });

  it("records the cost once per reply, also for an unusable one", async () => {
    fetchMock.mockResolvedValue(gemini("nope"));
    mockCreate.mockResolvedValue(groq(JSON.stringify(good)));
    await run();
    expect(mockRecord.mock.calls.map((c) => c[0].provider)).toEqual(["gemini", "groq"]);
  });

  it("switches off the client's own retries for the backup", async () => {
    mockCreate.mockResolvedValue(groq(JSON.stringify(good)));
    await run(["groq"]);
    expect(mockCreate.mock.calls[0][1]).toEqual({ signal: expect.any(AbortSignal), maxRetries: 0 });
  });

  it("reports that no request was sent without a provider or without time", async () => {
    expect(await run([])).toEqual({ ok: false, requestSent: false });
    expect(await run(["gemini", "groq"], 0)).toEqual({ ok: false, requestSent: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("deadline", () => {
  const never = () => new Promise<never>(() => {});
  const settle = async (p: Promise<unknown>) => {
    let done = false;
    void p.finally(() => (done = true)).catch(() => {});
    await jest.advanceTimersByTimeAsync(0);
    return () => done;
  };

  it("stops a stalled body after the main share, then gives the backup the remaining time", async () => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: never });
    mockCreate.mockImplementation(never);
    const pending = run();
    const done = await settle(pending);
    await jest.advanceTimersByTimeAsync(29_999);
    expect(mockCreate).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(14_999);
    expect(done()).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ ok: false, requestSent: true });
    expect(mockCreate.mock.calls[0][1].signal.aborted).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("gives a single provider the full time", async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(never);
    const pending = run(["gemini"]);
    const done = await settle(pending);
    await jest.advanceTimersByTimeAsync(44_999);
    expect(done()).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ ok: false, requestSent: true });
  });

  it("clears its timer after a reply", async () => {
    jest.useFakeTimers();
    await run();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("also bounds a question and a practice check when asked", async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(never);
    mockCreate.mockImplementation(never);
    const failures: unknown[] = [];
    const deadlineAt = Date.now() + 45_000;
    generateInterviewTurn(input, false, { deadlineAt }).catch((e) => failures.push(e));
    generateAnswerFeedback("Q", "A", "technical", { deadlineAt }).catch((e) => failures.push(e));
    await jest.advanceTimersByTimeAsync(45_000);
    expect(failures).toHaveLength(2);
  });

  it("sends the same requests as before without options", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => "x" });
    mockCreate.mockResolvedValue(groq('{"type":"question","question":"Next?"}'));
    await generateInterviewTurn(input, false);
    expect(Object.keys(fetchMock.mock.calls[0][1]).sort()).toEqual(["body", "headers", "method"]);
    expect(mockCreate.mock.calls[0]).toHaveLength(1);
  });
});
