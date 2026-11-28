jest.mock("../config", () => ({ interviewConfig: { weakScoreThreshold: 6 } }));

import {
  normalizeLegacyItems,
  mergeDoneState,
  isPlanStale,
  buildWeakTopicInput,
} from "../learningPlan";

describe("normalizeLegacyItems", () => {
  it("adds topicKey, done=false and steps=[] to legacy items", () => {
    const [item] = normalizeLegacyItems([{ topic: "  Docker  Basics", reason: "r", priority: "high" }]);
    expect(item).toMatchObject({ topicKey: "docker basics", done: false, steps: [] });
  });

  it("keeps existing fields and tolerates null", () => {
    const [item] = normalizeLegacyItems([
      { topic: "SQL", reason: "r", priority: "low", topicKey: "sql", steps: ["a"], done: true },
    ]);
    expect(item).toMatchObject({ topicKey: "sql", steps: ["a"], done: true });
    expect(normalizeLegacyItems(null)).toEqual([]);
  });
});

describe("mergeDoneState", () => {
  it("keeps done for matching keys and drops it for removed items", () => {
    const prev = [
      { topic: "Docker", reason: "", priority: "high" as const, topicKey: "docker", done: true },
      { topic: "Old", reason: "", priority: "low" as const, topicKey: "old", done: true },
    ];
    const next = [
      { topic: "docker", reason: "", priority: "high" as const },
      { topic: "SQL", reason: "", priority: "medium" as const, topicKey: "sql" },
    ];
    const merged = mergeDoneState(prev, next);
    expect(merged.find((t) => t.topicKey === "docker")?.done).toBe(true);
    expect(merged.find((t) => t.topicKey === "sql")?.done).toBe(false);
    expect(merged.some((t) => t.topicKey === "old")).toBe(false);
  });

  it("works with no previous plan", () => {
    expect(mergeDoneState(undefined, [{ topic: "A", reason: "", priority: "low" }])[0].done).toBe(false);
  });
});

describe("isPlanStale", () => {
  it("is true only when more interviews were completed than the plan used", () => {
    expect(isPlanStale(3, 2)).toBe(true);
    expect(isPlanStale(2, 2)).toBe(false);
    expect(isPlanStale(1, 2)).toBe(false);
  });
});

describe("buildWeakTopicInput", () => {
  const ans = (topic: string, score: number, q = "Q") => ({
    topic,
    topicKey: topic.toLowerCase(),
    score,
    createdAt: new Date(),
    question: q,
    answer: "A".repeat(400),
  });

  it("returns stats with up to 3 lowest-scoring answers, clipped", () => {
    const answers = [ans("Docker", 5), ans("Docker", 2), ans("Docker", 4), ans("Docker", 3), ans("SQL", 1)];
    const out = buildWeakTopicInput(
      [{ topic: "Docker" }],
      [{ topic: "Docker", averageScore: 3.5, answerCount: 4, weakCount: 4 }],
      answers
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ topic: "Docker", averageScore: 3.5, answerCount: 4 });
    expect(out[0].samples.map((s) => s.score)).toEqual([2, 3, 4]);
    expect(out[0].samples[0].answer.length).toBeLessThan(400);
  });

  it("skips suggestions without stats", () => {
    expect(buildWeakTopicInput([{ topic: "X" }], [], [])).toEqual([]);
  });
});
