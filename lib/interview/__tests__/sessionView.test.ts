import { answerShortfall, countAnsweredTurns, isValidSessionId, toInterviewDetail } from "../sessionView";
import type { InterviewSessionDoc } from "../store";

describe("countAnsweredTurns", () => {
  it("ignores missing, empty and whitespace answers", () => {
    expect(
      countAnsweredTurns([{ answer: "a" }, { answer: "" }, { answer: "   " }, {}, { answer: "b" }])
    ).toBe(2);
  });
});

describe("isValidSessionId", () => {
  it("accepts only 24-hex strings", () => {
    expect(isValidSessionId("507f1f77bcf86cd799439011")).toBe(true);
    expect(isValidSessionId("507f1f77bcf86cd79943901")).toBe(false);
    expect(isValidSessionId("zzzf1f77bcf86cd799439011")).toBe(false);
    expect(isValidSessionId(undefined)).toBe(false);
  });
});

describe("toInterviewDetail", () => {
  it("maps ids and dates to strings and omits resume text", () => {
    const doc = {
      _id: { toString: () => "abc" },
      userId: {},
      resumeText: "SECRET",
      resumeFileName: "cv.pdf",
      skills: [],
      role: "Dev",
      difficulty: "easy",
      durationMinutes: 30,
      status: "completed",
      turns: [{ question: "Q1", answer: "A1" }, { question: "Q2" }],
      feedback: { summary: "s", strengths: ["x"], improvements: ["y"], score: 7 },
      createdAt: new Date("2025-01-01T00:00:00Z"),
      updatedAt: new Date("2025-01-01T01:00:00Z"),
      completedAt: new Date("2025-01-01T00:30:00Z"),
    } as unknown as InterviewSessionDoc & { _id: { toString(): string }; feedback: NonNullable<InterviewSessionDoc["feedback"]> };

    const d = toInterviewDetail(doc);
    expect(d.id).toBe("abc");
    expect(d.createdAt).toBe("2025-01-01T00:00:00.000Z");
    expect(d.completedAt).toBe("2025-01-01T00:30:00.000Z");
    expect(d.turns).toEqual([{ question: "Q1", answer: "A1" }, { question: "Q2", answer: undefined }]);
    expect(d.feedback.score).toBe(7);
    expect(JSON.stringify(d)).not.toContain("SECRET");
  });
});

describe("toInterviewDetail round/mode/bestScore", () => {
  const base = {
    _id: { toString: () => "abc" },
    role: "Dev",
    difficulty: "easy",
    durationMinutes: 30,
    turns: [{ question: "Q1", answer: "A1", bestScore: 7 }, { question: "Q2", answer: "A2" }],
    feedback: { summary: "s", strengths: [], improvements: [], score: 7 },
    createdAt: new Date("2025-01-01T00:00:00Z"),
  };
  const view = (over: object) =>
    toInterviewDetail({ ...base, ...over } as unknown as Parameters<typeof toInterviewDetail>[0]);

  it("defaults old sessions to technical / real", () => {
    expect(view({})).toMatchObject({ round: "technical", mode: "real" });
  });
  it("returns stored round and mode and per-turn bestScore only when set", () => {
    const d = view({ round: "hr", mode: "practice" });
    expect(d).toMatchObject({ round: "hr", mode: "practice" });
    expect(d.turns[0].bestScore).toBe(7);
    expect(d.turns[1]).not.toHaveProperty("bestScore");
  });
  it("carries the verdict exclusion only when it is set", () => {
    expect(view({ excludedFromVerdict: true }).excludedFromVerdict).toBe(true);
    expect(view({})).not.toHaveProperty("excludedFromVerdict");
  });
  it("carries the missing answers only for an interview stored as excluded", () => {
    const short = { minAnswersForVerdict: 5 };
    expect(view({ ...short, excludedFromVerdict: true }).tooFewAnswers).toEqual({ answered: 2, needed: 5 });
    expect(view(short)).not.toHaveProperty("tooFewAnswers");
    expect(view({ excludedFromVerdict: true })).not.toHaveProperty("tooFewAnswers");
    expect(view({ ...short, mode: "practice", excludedFromVerdict: true })).not.toHaveProperty("tooFewAnswers");
    expect(view(short)).not.toHaveProperty("minAnswersForVerdict");
  });
});

describe("answerShortfall", () => {
  const turns = [{ question: "Q1", answer: "a" }, { question: "Q2", answer: "  " }, { question: "Q3", answer: "b" }, { question: "Q4" }];
  it.each([
    [{ turns, minAnswersForVerdict: 3 }, { answered: 2, needed: 3 }],
    [{ turns, minAnswersForVerdict: 3, mode: "real" as const }, { answered: 2, needed: 3 }],
    [{ turns, minAnswersForVerdict: 2 }, null],
    [{ turns }, null],
    [{ turns, minAnswersForVerdict: 3, mode: "practice" as const }, null],
  ])("case %#", (session, expected) => expect(answerShortfall(session)).toEqual(expected));
});
