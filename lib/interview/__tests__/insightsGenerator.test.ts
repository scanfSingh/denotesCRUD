jest.mock("@/lib/ai/budget", () => ({
  AiBudgetError: class AiBudgetError extends Error {},
  isProviderOverCap: jest.fn().mockResolvedValue(false),
}));
jest.mock("@/lib/ai/spend", () => ({ recordTokenSpend: jest.fn().mockResolvedValue(undefined) }));
jest.mock("../config", () => ({
  interviewConfig: {
    weakScoreThreshold: 6,
    gemini: { apiKey: "gk", model: "m", temperature: 0.2 },
    groq: { apiKey: "", model: "g", baseUrl: "http://x", temperature: 0.2 },
  },
}));
jest.mock("openai", () => jest.fn());

import { generateLearningInsights } from "../insightsGenerator";

const sessions = [
  {
    role: "Dev",
    skills: ["React"],
    difficulty: "easy" as const,
    feedback: { summary: "s", strengths: ["a"], improvements: ["b"], score: 6 },
    completedAt: new Date(),
  },
];

function mockGemini(text: string) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
  }) as unknown as typeof fetch;
}

const weak = [
  {
    topic: "Docker",
    averageScore: 3.5,
    answerCount: 4,
    samples: [{ question: "What is a layer?", answer: "no idea", score: 2 }],
  },
];

describe("generateLearningInsights", () => {
  it("includes weak topics and sample answers in the prompt", async () => {
    mockGemini(JSON.stringify({ overallSummary: "s", topics: [] }));
    await generateLearningInsights(sessions, weak);
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    const prompt = body.contents[0].parts[0].text;
    expect(prompt).toContain("Docker");
    expect(prompt).toContain("3.5/10");
    expect(prompt).toContain("What is a layer?");
  });

  it("sanitizes steps, ranks weak topics high and attaches scores", async () => {
    mockGemini(
      JSON.stringify({
        overallSummary: "sum",
        topics: [
          { topic: "SQL", reason: "r", priority: "bogus", steps: ["a"] },
          { topic: "docker", reason: "r", priority: "low", steps: ["1", " 2 ", "3", "4", "5", 7, ""] },
          { topic: "SQL", reason: "dup", priority: "high" },
        ],
      })
    );
    const res = await generateLearningInsights(sessions, weak);
    expect(res.topics.map((t) => t.topic)).toEqual(["docker", "SQL"]);
    expect(res.topics[0]).toMatchObject({
      priority: "high",
      topicKey: "docker",
      averageScore: 3.5,
      answerCount: 4,
      steps: ["1", "2", "3", "4"],
    });
    expect(res.topics[1]).toMatchObject({ priority: "medium", steps: ["a"] });
    expect(res.topics[1].averageScore).toBeUndefined();
  });

  it("caps items at 8 and works without weak topics", async () => {
    const topics = Array.from({ length: 12 }, (_, i) => ({ topic: `T${i}`, reason: "r", priority: "low" }));
    mockGemini(JSON.stringify({ overallSummary: "s", topics }));
    const res = await generateLearningInsights(sessions);
    expect(res.topics).toHaveLength(8);
    expect(res.topics[0].steps).toEqual([]);
  });
});
