jest.mock("@/lib/ai/budget", () => ({
  AiBudgetError: class AiBudgetError extends Error {},
  isProviderOverCap: jest.fn().mockResolvedValue(false),
}));
jest.mock("@/lib/ai/spend", () => ({ recordTokenSpend: jest.fn().mockResolvedValue(undefined) }));
jest.mock("../config", () => ({
  interviewConfig: {
    gemini: { apiKey: "gk", model: "m", temperature: 0.2 },
    groq: { apiKey: "", model: "g", baseUrl: "http://x", temperature: 0.2 },
  },
}));
jest.mock("openai", () => jest.fn());

import { buildSystemPrompt, generateAnswerFeedback, generateInterviewTurn } from "../generator";

const input = {
  resumeText: "r",
  skills: ["React"],
  role: "Dev",
  difficulty: "easy" as const,
  turns: [{ question: "Q1", answer: "A1" }],
};

function mockGemini(text: string) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
  }) as unknown as typeof fetch;
}

describe("buildSystemPrompt", () => {
  it("includes each round's rubric", () => {
    expect(buildSystemPrompt("technical")).toContain("correctness");
    expect(buildSystemPrompt("behavioral")).toContain("STAR");
    expect(buildSystemPrompt("system-design")).toContain("trade-offs");
    expect(buildSystemPrompt("hr")).toContain("confidence");
  });
  it("only asks for feedback in practice mode", () => {
    expect(buildSystemPrompt("technical", "practice")).toContain('"right"');
    expect(buildSystemPrompt("technical", "real")).not.toContain('"right"');
  });
  it("mentions adaptivity only when adaptive", () => {
    expect(buildSystemPrompt("technical", "practice", true)).toContain("adaptive");
    expect(buildSystemPrompt("technical", "practice", false)).not.toContain("adaptive");
  });
});

describe("generateInterviewTurn rounds", () => {
  it("sends the round rubric in the final prompt too", async () => {
    mockGemini(JSON.stringify({ type: "feedback", summary: "s", strengths: [], improvements: [], score: 5 }));
    await generateInterviewTurn({ ...input, round: "behavioral" }, true);
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    expect(body.systemInstruction.parts[0].text).toContain("STAR");
  });

  it("parses combined feedback and question in one call", async () => {
    mockGemini(
      JSON.stringify({
        type: "question",
        question: "Next?",
        feedback: { score: 8, right: ["a"], missing: ["b"], strong: ["c"] },
      })
    );
    const res = await generateInterviewTurn({ ...input, mode: "practice" }, false);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(res).toEqual({
      type: "question",
      question: "Next?",
      feedback: { score: 8, right: ["a"], missing: ["b"], strong: ["c"] },
    });
  });

  it("returns feedback null for malformed feedback but keeps the question", async () => {
    mockGemini(JSON.stringify({ type: "question", question: "Next?", feedback: { score: "bad" } }));
    const res = await generateInterviewTurn({ ...input, mode: "practice" }, false);
    expect(res).toEqual({ type: "question", question: "Next?", feedback: null });
  });

  it("returns feedback null for non-JSON text in practice mode", async () => {
    mockGemini("What about caching?");
    const res = await generateInterviewTurn({ ...input, mode: "practice" }, false);
    expect(res).toEqual({ type: "question", question: "What about caching?", feedback: null });
  });

  it("omits feedback in real mode", async () => {
    mockGemini(JSON.stringify({ type: "question", question: "Next?" }));
    const res = await generateInterviewTurn(input, false);
    expect(res).toEqual({ type: "question", question: "Next?" });
  });
});

describe("hidden score for real + adaptive", () => {
  it("asks for lastScore only in real mode when adaptive, and no feedback text", () => {
    const p = buildSystemPrompt("technical", "real", true);
    expect(p).toContain("lastScore");
    expect(p).not.toContain('"right"');
    expect(buildSystemPrompt("technical", "real", false)).not.toContain("lastScore");
    expect(buildSystemPrompt("technical", "real", false)).not.toContain("adaptive");
    expect(buildSystemPrompt("technical", "practice", true)).not.toContain("lastScore");
  });
  it("parses lastScore tolerantly", async () => {
    mockGemini(JSON.stringify({ type: "question", question: "Next?", lastScore: 9 }));
    expect(await generateInterviewTurn({ ...input, adaptive: true }, false)).toEqual({
      type: "question",
      question: "Next?",
      lastScore: 9,
    });
    mockGemini(JSON.stringify({ type: "question", question: "Next?", lastScore: "high" }));
    expect(await generateInterviewTurn({ ...input, adaptive: true }, false)).toMatchObject({ lastScore: null });
    mockGemini("plain text question");
    expect(await generateInterviewTurn({ ...input, adaptive: true }, false)).toMatchObject({ lastScore: null });
  });
  it("does not expect a score when not adaptive", async () => {
    mockGemini(JSON.stringify({ type: "question", question: "Next?", lastScore: 9 }));
    expect(await generateInterviewTurn(input, false)).toEqual({ type: "question", question: "Next?" });
  });
});

describe("generateAnswerFeedback", () => {
  it.each([
    ["technical", "correctness"],
    ["behavioral", "STAR"],
    ["system-design", "trade-offs"],
    ["hr", "confidence"],
  ] as const)("puts the %s rubric in the retry prompt", async (round, word) => {
    mockGemini(JSON.stringify({ type: "feedback-only", feedback: { score: 6, right: ["a"], missing: [], strong: [] } }));
    await generateAnswerFeedback("Q", "A", round);
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    expect(body.systemInstruction.parts[0].text).toContain("Scoring rubric:");
    expect(body.systemInstruction.parts[0].text).toContain(word);
  });
  it("defaults to the technical rubric", async () => {
    mockGemini(JSON.stringify({ type: "feedback-only", feedback: { score: 6, right: ["a"], missing: [], strong: [] } }));
    await generateAnswerFeedback("Q", "A");
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    expect(body.systemInstruction.parts[0].text).toContain("correctness");
  });
  it("returns sanitized feedback from one call", async () => {
    mockGemini(JSON.stringify({ type: "feedback-only", feedback: { score: 6, right: ["a"], missing: [], strong: ["c"] } }));
    const res = await generateAnswerFeedback("Q", "A");
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(res.feedback).toEqual({ score: 6, right: ["a"], missing: [], strong: ["c"] });
  });
  it("returns null on malformed JSON", async () => {
    mockGemini("not json");
    expect((await generateAnswerFeedback("Q", "A")).feedback).toBeNull();
  });
});
