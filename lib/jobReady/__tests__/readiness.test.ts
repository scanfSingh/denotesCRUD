import { buildReadiness, computeCvStats } from "../readiness";

const cv = [
  { id: "t1", title: "React", cvKey: "react" },
  { id: "t2", title: "SQL", cvKey: "sql" },
  { id: "t3", title: "Docker", cvKey: "docker" },
  { id: "t4", title: "Go", cvKey: "go" },
  { id: "t5", title: "Rust", cvKey: "rust" },
];
const ans = (topic: string, score: number, day = 1) => ({
  topic,
  topicKey: topic.toLowerCase(),
  score,
  createdAt: new Date(`2026-01-${String(day).padStart(2, "0")}`),
});

describe("buildReadiness", () => {
  it("with no answers shows 0 covered, null average and no invented numbers", () => {
    const r = buildReadiness(cv, [], 6);
    expect(r.totalCvTopics).toBe(5);
    expect(r.coveredCount).toBe(0);
    expect(r.averageScore).toBeNull();
    expect(r.weakCount).toBe(0);
    expect(r.hasInterviewData).toBe(false);
    expect(r.topics.every((t) => t.averageScore === null && t.answerCount === 0)).toBe(true);
  });

  it("computes covered, average of per-topic averages (1 dp) and weak count by threshold", () => {
    const r = buildReadiness(cv, [ans("React", 5), ans("React", 6), ans("SQL", 9), ans("Unknown", 1)], 6);
    expect(r.coveredCount).toBe(2);
    // React avg 5.5, SQL avg 9 -> mean 7.25 -> 7.3
    expect(r.averageScore).toBe(7.3);
    expect(r.weakCount).toBe(1);
    const react = r.topics.find((t) => t.cvKey === "react");
    expect(react).toMatchObject({ averageScore: 5.5, answerCount: 2, weakCount: 1, weak: true });
    expect(r.topics.find((t) => t.cvKey === "sql")?.weak).toBe(false);
  });

  it("is not weak when the average equals the threshold", () => {
    const r = buildReadiness(cv, [ans("React", 6)], 6);
    expect(r.weakCount).toBe(0);
  });

  it("ranks next to revise: weak ascending, then not practised in CV order, max 3", () => {
    const r = buildReadiness(cv, [ans("React", 5), ans("SQL", 2), ans("Docker", 9)], 6);
    expect(r.nextToRevise.map((n) => [n.title, n.reason])).toEqual([
      ["SQL", "weak"],
      ["React", "weak"],
      ["Go", "not-practised"],
    ]);
    expect(r.nextToRevise[2].averageScore).toBeNull();
    expect(r.nextToRevise.every((n) => n.topicId)).toBe(true);
  });

  it("breaks weak ties by more weak answers, then title", () => {
    const r = buildReadiness(
      [
        { id: "a", title: "Beta", cvKey: "beta" },
        { id: "b", title: "Alpha", cvKey: "alpha" },
      ],
      [ans("Beta", 4), ans("Alpha", 4)],
      6
    );
    expect(r.nextToRevise.map((n) => n.title)).toEqual(["Alpha", "Beta"]);
  });

  it("uses only the 200 most recent answers", () => {
    const old = Array.from({ length: 50 }, () => ans("React", 1, 1));
    const recent = Array.from({ length: 200 }, () => ans("React", 9, 20));
    const r = computeCvStats(cv, [...old, ...recent], 6);
    const react = r.topics.find((t) => t.cvKey === "react");
    expect(react?.answerCount).toBe(200);
    expect(react?.averageScore).toBe(9);
  });

  it("returns other topics for answers that match no CV topic", () => {
    const r = computeCvStats(cv, [ans("React", 5), ans("Kubernetes", 3)], 6);
    expect(r.otherTopics.map((t) => t.topic)).toEqual(["Kubernetes"]);
  });
});
