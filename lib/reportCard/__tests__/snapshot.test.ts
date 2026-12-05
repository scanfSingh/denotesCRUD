import { buildSkills, buildSnapshot, formatCardDate, formatDisplayName, isImproving, skillLevel } from "../snapshot";

const session = (i: number, score: number, role = "Backend", difficulty = "Medium") => ({
  id: `s${i}`,
  role,
  difficulty,
  score,
  completedAt: new Date(Date.UTC(2026, 0, 1 + i)),
});
const input = { nameFormat: "full" as const, openToWork: false, location: "", linkedinUrl: "" };

describe("formatDisplayName", () => {
  it("formats", () => {
    expect(formatDisplayName("Ada King Lovelace", "full")).toBe("Ada King Lovelace");
    expect(formatDisplayName("Ada King Lovelace", "first-last-initial")).toBe("Ada L.");
    expect(formatDisplayName("Ada", "first-last-initial")).toBe("Ada");
    expect(formatDisplayName("Ada Lovelace", "first")).toBe("Ada");
    expect(formatDisplayName("", "full")).toBe("Job-ready candidate");
    expect(formatDisplayName("x".repeat(200), "full")).toHaveLength(80);
  });
});

describe("skills", () => {
  it("levels", () => {
    expect(skillLevel(9)).toBe("Expert");
    expect(skillLevel(8)).toBe("Strong");
    expect(skillLevel(7)).toBe("Good");
    expect(skillLevel(6.9)).toBeNull();
  });
  it("sorts desc, caps at 6, excludes uncovered", () => {
    const topics = [
      { title: "B", average: 8 },
      { title: "A", average: 8 },
      { title: "C", average: 9.5 },
      { title: "D", average: 6.9 },
      { title: "E", average: null },
      ...["F", "G", "H", "I", "J"].map((t) => ({ title: t, average: 7.5 })),
    ];
    const out = buildSkills(topics);
    expect(out).toHaveLength(6);
    expect(out.map((s) => s.topic).slice(0, 3)).toEqual(["C", "A", "B"]);
    expect(out.find((s) => s.topic === "D" || s.topic === "E")).toBeUndefined();
  });
});

describe("isImproving", () => {
  it("only for five strictly increasing", () => {
    expect(isImproving([8, 8.1, 8.2, 8.3, 8.4])).toBe(true);
    expect(isImproving([8, 8, 8.2, 8.3, 8.4])).toBe(false);
    expect(isImproving([8, 8.5, 8.2, 8.6, 8.7])).toBe(false);
    expect(isImproving([8, 8.1, 8.2, 8.3])).toBe(false);
  });
});

describe("buildSnapshot", () => {
  const five = [8, 8.2, 8.4, 8.6, 9].map((s, i) => session(i, s, i === 4 ? "Frontend" : "Backend", i === 4 ? "Hard" : "Medium"));
  it("builds from the latest session and last five", () => {
    const snap = buildSnapshot({
      userName: "Ada Lovelace",
      sessions: [session(-1, 5), ...five],
      skillTopics: [{ title: "React", average: 9.2 }],
      questionsCount: 42,
      input: { ...input, nameFormat: "first-last-initial", openToWork: true, location: "Pune", linkedinUrl: "https://www.linkedin.com/in/ada" },
      now: new Date("2026-02-01T00:00:00Z"),
    });
    expect(snap).toMatchObject({
      displayName: "Ada L.",
      role: "Frontend",
      difficulty: "Hard",
      displayAverage: "8.4",
      interviewsCount: 6,
      questionsCount: 42,
      improving: true,
      openToWork: true,
      openToWorkNote: "Pune",
      linkedinUrl: "https://www.linkedin.com/in/ada",
    });
    expect(snap!.scores).toHaveLength(5);
    expect(snap!.skills).toEqual([{ topic: "React", level: "Expert", score: 9.2 }]);
  });
  it("returns null unless ready", () => {
    expect(buildSnapshot({ userName: "A", sessions: five.slice(0, 4), skillTopics: [], questionsCount: 0, input })).toBeNull();
    const low = [7, 7, 7, 7, 7].map((s, i) => session(i, s));
    expect(buildSnapshot({ userName: "A", sessions: low, skillTopics: [], questionsCount: 0, input })).toBeNull();
  });
  it("drops the note when not open to work", () => {
    const snap = buildSnapshot({ userName: "A", sessions: five, skillTopics: [], questionsCount: 0, input: { ...input, location: "Pune" } });
    expect(snap).not.toHaveProperty("openToWorkNote");
  });
  it("formats dates in UTC", () => {
    expect(formatCardDate("2026-03-05T23:59:00Z")).toBe("5 Mar 2026");
  });
});
