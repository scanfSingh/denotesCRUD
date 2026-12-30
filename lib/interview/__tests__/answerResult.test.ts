import { answerResult } from "../answerResult";

const answered = { question: "Q", answer: "A" };
const scored = { ...answered, score: 7, tip: "Name an example." };

describe("answerResult", () => {
  it.each([undefined, "", "  "])("has nothing for the blank answer %p", (answer) => {
    expect(answerResult({ ...scored, bestScore: 8, answer }, "ready", true)).toEqual({});
  });

  it("shows the stored score and tip", () => {
    expect(answerResult(scored, "ready", false)).toEqual({
      line: { kind: "score", text: "Score: 7/10" },
      tip: "Name an example.",
    });
    expect(answerResult({ ...answered, score: 10 }, "ready", false)).toEqual({ line: { kind: "score", text: "Score: 10/10" } });
  });

  it("says so when there is no stored score", () => {
    expect(answerResult(answered, "ready", false)).toEqual({ line: { kind: "missing", text: "Not scored" } });
    expect(answerResult(answered, "ready", true)).toEqual({ line: { kind: "missing", text: "Not scored" } });
  });

  it("shows the best practice score instead of the score, with the tip", () => {
    const practice = { ...scored, bestScore: 7 };
    const best = { kind: "best", text: "Best: 7 / 10" };
    expect(answerResult(practice, "ready", true)).toEqual({ line: best, tip: "Name an example." });
    expect(answerResult(practice, "ready", false).line).toEqual({ kind: "score", text: "Score: 7/10" });
    expect(answerResult({ ...answered, bestScore: 7 }, "ready", false).line?.kind).toBe("missing");
  });

  it.each([undefined, "unavailable" as const])("keeps only the best line when scores are %p", (scores) => {
    expect(answerResult(scored, scores, false)).toEqual({});
    expect(answerResult({ ...scored, bestScore: 7 }, scores, true)).toEqual({ line: { kind: "best", text: "Best: 7 / 10" } });
  });
});
