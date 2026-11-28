import { buildHomeSummary } from "../homeSummary";
import type { ProgressView } from "../progress";

const pt = (score: number, i = 0) => ({
  sessionId: `s${i}`, role: "dev", difficulty: "mid", score, completedAt: "2025-01-01",
});
const topic = (t: string, averageScore: number) => ({ topic: t, averageScore, answerCount: 2, weakCount: 1 });
const view = (over: Partial<ProgressView> = {}): ProgressView => ({
  trend: [], topics: [], suggestions: [], hasAnswerData: false, ...over,
});

describe("buildHomeSummary", () => {
  it("is empty with no data", () => {
    const s = buildHomeSummary(view(), { plan: null, completedSessionCount: 0, stale: false });
    expect(s.isEmpty).toBe(true);
    expect(s.latestScore).toBeNull();
    expect(s.averageScore).toBeNull();
    expect(s.plan).toBeNull();
  });

  it("handles null inputs", () => {
    const s = buildHomeSummary(null, null);
    expect(s.isEmpty).toBe(true);
    expect(s.sessionsCompleted).toBe(0);
  });

  it("computes latest and rounded average", () => {
    const s = buildHomeSummary(view({ trend: [pt(5, 1), pt(6, 2), pt(8, 3)] }), null);
    expect(s.latestScore).toBe(8);
    expect(s.averageScore).toBe(6.3);
    expect(s.trendScores).toEqual([5, 6, 8]);
    expect(s.sessionsCompleted).toBe(3);
    expect(s.isEmpty).toBe(false);
  });

  it("uses the larger of trend length and plan completedSessionCount", () => {
    expect(buildHomeSummary(null, { plan: null, completedSessionCount: 4, stale: false }).sessionsCompleted).toBe(4);
    expect(buildHomeSummary(view({ trend: [pt(5)] }), { plan: null, completedSessionCount: 4, stale: false }).sessionsCompleted).toBe(4);
    expect(buildHomeSummary(view({ trend: [pt(5), pt(6)] }), { plan: null, completedSessionCount: 1, stale: false }).sessionsCompleted).toBe(2);
  });

  it("is not empty when only answer data exists", () => {
    expect(buildHomeSummary(view({ hasAnswerData: true }), null).isEmpty).toBe(false);
  });

  it("returns max 3 weakest topics, lowest first, without mutating input", () => {
    const topics = [topic("a", 7), topic("b", 3), topic("c", 5), topic("d", 4)];
    const s = buildHomeSummary(view({ topics }), null);
    expect(s.weakestTopics.map((t) => t.topic)).toEqual(["b", "d", "c"]);
    expect(topics[0].topic).toBe("a");
  });

  it("caps suggestions at 3, keeping matched topics", () => {
    const suggestions = [1, 2, 3, 4].map((n) => ({
      topic: `t${n}`, averageScore: n, weakCount: 1,
      ...(n === 1 ? { matchedTopic: { id: "x", title: "X" } } : {}),
    }));
    const s = buildHomeSummary(view({ suggestions }), null);
    expect(s.suggestions).toHaveLength(3);
    expect(s.suggestions[0].matchedTopic?.id).toBe("x");
  });

  it("counts done plan items and carries stale", () => {
    const s = buildHomeSummary(null, {
      plan: { topics: [{ done: true }, { done: false }, { done: true }, { done: false }, { done: false }] },
      completedSessionCount: 2,
      stale: true,
    });
    expect(s.plan).toEqual({ done: 2, total: 5, stale: true });
  });
});
