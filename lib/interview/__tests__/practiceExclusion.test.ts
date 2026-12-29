import { computeJobReadyVerdict, countsTowardVerdict } from "../jobReadyVerdict";
import { aggregateProgress, type TrendPoint } from "../progress";
import { buildHomeSummary } from "../homeSummary";
import { buildSnapshot } from "@/lib/reportCard/snapshot";

const pt = (i: number, score: number, mode?: "practice" | "real"): TrendPoint => ({
  sessionId: `s${i}`,
  role: "Dev",
  difficulty: "medium",
  score,
  completedAt: new Date(2025, 0, i + 1).toISOString(),
  ...(mode ? { mode } : {}),
});

describe("computeJobReadyVerdict ignores practice", () => {
  it("stays ready with 5 real plus low practice noise", () => {
    const trend = [pt(0, 8), pt(1, 8), pt(2, 8), pt(3, 8), pt(4, 8), pt(5, 2, "practice")];
    const v = computeJobReadyVerdict(trend);
    expect(v.status).toBe("ready");
    expect(v.count).toBe(5);
  });
  it("stays insufficient with 4 real plus practice", () => {
    const trend = [pt(0, 9), pt(1, 9), pt(2, 9), pt(3, 9), pt(4, 10, "practice")];
    expect(computeJobReadyVerdict(trend).status).toBe("insufficient");
  });
  it("treats missing mode as real", () => {
    expect(computeJobReadyVerdict([pt(0, 9)]).count).toBe(1);
  });
});

describe("buildSnapshot ignores practice sessions", () => {
  const input = { nameFormat: "first", openToWork: false, location: "", linkedinUrl: "" } as never;
  const s = (i: number, score: number, mode?: "practice" | "real") => ({
    id: `s${i}`,
    role: "Dev",
    difficulty: "medium",
    score,
    completedAt: new Date(2025, 0, i + 1),
    ...(mode ? { mode } : {}),
  });
  it("counts only real sessions", () => {
    const snap = buildSnapshot({
      userName: "Ann",
      sessions: [s(0, 8), s(1, 8), s(2, 8), s(3, 8), s(4, 8), s(5, 10, "practice")],
      skillTopics: [],
      questionsCount: 5,
      input,
    });
    expect(snap?.interviewsCount).toBe(5);
  });
  it("is null when only practice would make it ready", () => {
    const snap = buildSnapshot({
      userName: "Ann",
      sessions: [s(0, 9), s(1, 9), s(2, 9), s(3, 9), s(4, 9, "practice")],
      skillTopics: [],
      questionsCount: 5,
      input,
    });
    expect(snap).toBeNull();
  });
});

describe("aggregateProgress", () => {
  it("keeps practice points labelled in the trend and counts practice answers in topics", () => {
    const view = aggregateProgress(
      [
        { id: "a", role: "Dev", difficulty: "easy", score: 5, completedAt: "2025-01-01", mode: "practice" },
        { id: "b", role: "Dev", difficulty: "easy", score: 7, completedAt: "2025-01-02" },
      ],
      [{ topic: "React", topicKey: "react", score: 4, createdAt: "2025-01-01" }],
      6
    );
    expect(view.trend.map((t) => t.mode)).toEqual(["practice", undefined]);
    expect(view.topics[0]).toMatchObject({ topic: "React", answerCount: 1 });
  });
});

describe("interviews stored as excluded from the verdict", () => {
  const session = (i: number, score: number, excluded = false) => ({
    id: `s${i}`,
    role: "Dev",
    difficulty: "medium",
    score,
    completedAt: new Date(2025, 0, i + 1),
    ...(excluded ? { excludedFromVerdict: true as const } : {}),
  });
  const five = [0, 1, 2, 3, 4].map((i) => session(i, 8));

  it("countsTowardVerdict skips practice and excluded, and keeps documents without either field", () => {
    expect(countsTowardVerdict({})).toBe(true);
    expect(countsTowardVerdict({ mode: "real", excludedFromVerdict: false })).toBe(true);
    expect(countsTowardVerdict({ mode: "practice" })).toBe(false);
    expect(countsTowardVerdict({ mode: "real", excludedFromVerdict: true })).toBe(false);
  });

  it("stay in the trend and home numbers but do not change the verdict", () => {
    const view = aggregateProgress([...five, session(5, 2, true)], [], 6);
    expect(view.trend).toHaveLength(6);
    expect(view.trend.filter((p) => "excludedFromVerdict" in p)).toHaveLength(1);
    expect(computeJobReadyVerdict(view.trend)).toMatchObject({ status: "ready", count: 5 });
    expect(buildHomeSummary(view, null)).toMatchObject({ sessionsCompleted: 6, latestScore: 2 });
  });

  it("are left out of the report card and its interview count", () => {
    const args = {
      userName: "Ann",
      skillTopics: [],
      questionsCount: 5,
      input: { nameFormat: "first", openToWork: false, location: "", linkedinUrl: "" } as never,
    };
    expect(buildSnapshot({ ...args, sessions: [...five, session(5, 10, true)] })?.interviewsCount).toBe(5);
    expect(buildSnapshot({ ...args, sessions: [...five.slice(1), session(5, 10, true)] })).toBeNull();
  });
});
