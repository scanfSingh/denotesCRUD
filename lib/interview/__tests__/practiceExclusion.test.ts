import { computeJobReadyVerdict } from "../jobReadyVerdict";
import { aggregateProgress, type TrendPoint } from "../progress";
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
