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

import { generateInterviewTurn } from "../generator";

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

describe("generateInterviewTurn final feedback", () => {
  it("asks for answerScores in the prompt and returns them raw", async () => {
    const scores = [{ turn: 1, topic: "React", score: 7 }];
    mockGemini(JSON.stringify({ type: "feedback", summary: "s", strengths: ["a"], improvements: ["b"], score: 7, answerScores: scores }));
    const res = await generateInterviewTurn(input, true);
    expect(res).toMatchObject({ type: "feedback", score: 7, answerScores: scores });
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    expect(body.systemInstruction.parts[0].text).toContain("answerScores");
  });

  it("tolerates a response without answerScores", async () => {
    mockGemini(JSON.stringify({ type: "feedback", summary: "s", strengths: [], improvements: [], score: 5 }));
    const res = await generateInterviewTurn(input, true);
    expect(res).toMatchObject({ type: "feedback", score: 5 });
    expect((res as { answerScores?: unknown }).answerScores).toBeUndefined();
  });
});

describe("generateInterviewTurn CV topics", () => {
  const promptOf = () => JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body).contents[0].parts[0].text as string;
  const cvTopics = ["React", "Node.js", "System Design"];

  it("lists the CV topic titles verbatim and asks for capped feedback and tip in the final prompt", async () => {
    mockGemini(JSON.stringify({ type: "feedback", summary: "s", strengths: [], improvements: [], score: 5 }));
    await generateInterviewTurn({ ...input, cvTopics }, true);
    const prompt = promptOf();
    expect(prompt).toContain("React | Node.js | System Design");
    expect(prompt).toContain("verbatim");
    expect(prompt).toContain("at most the 12 lowest-scoring answers");
    expect(prompt).toContain('"feedback"');
    expect(prompt).toContain('"tip"');
  });

  it("mentions the preferred labels for questions without the feedback request", async () => {
    mockGemini(JSON.stringify({ type: "question", question: "Next?" }));
    await generateInterviewTurn({ ...input, cvTopics }, false);
    const prompt = promptOf();
    expect(prompt).toContain("React | Node.js | System Design");
    expect(prompt).not.toContain("lowest-scoring");
  });

  it("leaves the prompt unchanged when there are no CV topics", async () => {
    mockGemini(JSON.stringify({ type: "feedback", summary: "s", strengths: [], improvements: [], score: 5 }));
    await generateInterviewTurn({ ...input, cvTopics: [] }, true);
    const withEmpty = promptOf();
    mockGemini(JSON.stringify({ type: "feedback", summary: "s", strengths: [], improvements: [], score: 5 }));
    await generateInterviewTurn(input, true);
    expect(promptOf()).toBe(withEmpty);
    expect(withEmpty).not.toContain("Preferred topic labels");
    expect(withEmpty).not.toContain("lowest-scoring");
  });
});
