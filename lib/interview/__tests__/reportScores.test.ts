/** @jest-environment node */
jest.mock("../answerScoreStore", () => ({ getAnswerScoresForSession: jest.fn() }));
jest.mock("@/lib/export/enabled", () => ({ resolvedFlags: jest.fn() }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn() }));

import { resolvedFlags } from "@/lib/export/enabled";
import { logError } from "@/lib/logger";
import { getAnswerScoresForSession, type InterviewAnswerScoreDoc } from "../answerScoreStore";
import { matchScores, withAnswerScores } from "../reportScores";

const flags = resolvedFlags as jest.Mock;
const read = getAnswerScoresForSession as jest.Mock;
const USER = "507f1f77bcf86cd799439011";
const SESSION = "507f1f77bcf86cd799439021";

const row = (turnIndex: number, over: Record<string, unknown> = {}) =>
  ({ turnIndex, question: `Q${turnIndex}`, answer: `A${turnIndex}`, score: 7, ...over }) as unknown as InterviewAnswerScoreDoc;
const turn = (n: number) => ({ question: `Q${n}`, answer: `A${n}` });

beforeEach(() => {
  jest.resetAllMocks();
  flags.mockResolvedValue({ interview: { progressTracking: true } });
});

describe("matchScores", () => {
  it("adds the score and tip only to the answers that have a row", () => {
    const turns = [turn(0), turn(1), { ...turn(2), bestScore: 5 }];
    expect(matchScores(turns, [row(0), row(2, { score: 4, tip: "Name an example." })])).toStrictEqual([
      { ...turn(0), score: 7 },
      turn(1),
      { ...turn(2), bestScore: 5, score: 4, tip: "Name an example." },
    ]);
    expect(matchScores(turns, [])).toStrictEqual(turns);
  });

  it("counts answered turns only, so blank ones do not shift the scores", () => {
    const turns = [{ question: "skipped" }, turn(0), { question: "blank", answer: "  " }, turn(1), { question: "open" }];
    expect(matchScores(turns, [row(0, { score: 3 }), row(1, { score: 9 })])).toStrictEqual([
      turns[0],
      { ...turn(0), score: 3 },
      turns[2],
      { ...turn(1), score: 9 },
      turns[4],
    ]);
  });

  it.each([
    ["another question", { question: "Other" }],
    ["another answer", { answer: "A0 " }],
    ["another index", { turnIndex: 1 }],
    ["a score of 0", { score: 0 }],
    ["a score of 11", { score: 11 }],
    ["a score that is not a number", { score: NaN }],
    ["a score stored as text", { score: "7" }],
  ])("gives no score or tip for a row with %s", (_name, over) => {
    expect(matchScores([turn(0)], [row(0, { tip: "T", ...over })])).toStrictEqual([turn(0)]);
  });

  it("keeps the scores of two identical answers apart, and uses the first of duplicate rows", () => {
    const same = { question: "Q", answer: "A" };
    const rows = [row(0, { ...same, score: 2 }), row(1, { ...same, score: 8 }), row(1, { ...same, score: 5 })];
    expect(matchScores([same, same], rows).map((t) => t.score)).toEqual([2, 8]);
  });
});

describe("withAnswerScores", () => {
  it("reads the rows of this user and session", async () => {
    read.mockResolvedValue([row(0)]);
    expect(await withAnswerScores(USER, SESSION, [turn(0)])).toStrictEqual({
      turns: [{ ...turn(0), score: 7 }],
      scores: "ready",
    });
    expect(read.mock.calls).toEqual([[USER, SESSION]]);
  });

  it.each([[{ interview: { progressTracking: false } }], [{}]])("reads nothing and says nothing with flags %j", async (off) => {
    flags.mockResolvedValue(off);
    expect(await withAnswerScores(USER, SESSION, [turn(0)])).toStrictEqual({ turns: [turn(0)] });
    expect(read).not.toHaveBeenCalled();
  });

  it("reports a failed read as unavailable and logs ids only", async () => {
    const error = new Error("db down");
    read.mockRejectedValue(error);
    expect(await withAnswerScores(USER, SESSION, [turn(0)])).toStrictEqual({ turns: [turn(0)], scores: "unavailable" });
    expect((logError as jest.Mock).mock.calls).toEqual([
      ["lib/interview/reportScores", error, { userId: USER, sessionId: SESSION }],
    ]);
  });
});
