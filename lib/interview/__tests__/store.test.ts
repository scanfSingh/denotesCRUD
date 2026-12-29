const updateOne = jest.fn();
const insertOne = jest.fn().mockResolvedValue({ insertedId: "id1" });
const updateMany = jest.fn();
const toArray = jest.fn();
const find = jest.fn((..._args: unknown[]) => ({ sort: () => ({ limit: () => ({ toArray }) }) }));

jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id: string) {}
    toString() {
      return this.id;
    }
  },
}));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({ db: () => ({ collection: () => ({ updateOne, updateMany, find, insertOne }) }) }),
  },
}));

import {
  closeWithoutAnswers,
  createInterviewSession,
  getCompletedInterviewFeedbacks,
  getCompletedSessionScores,
  saveRetry,
  scrubSessionResumeCopies,
} from "../store";

const ID = "507f1f77bcf86cd799439011";

beforeEach(() => jest.clearAllMocks());

describe("closeWithoutAnswers (replaces completeInterviewWithoutFeedback)", () => {
  it("marks completed with endedWithoutAnswers and writes no feedback", async () => {
    updateOne.mockResolvedValue({ matchedCount: 1 });
    await closeWithoutAnswers({ userId: ID, sessionId: ID });
    const update = updateOne.mock.calls[0][1];
    expect(update.$set.status).toBe("completed");
    expect(update.$set.endedWithoutAnswers).toBe(true);
    expect(update.$set.completedAt).toBeInstanceOf(Date);
    expect(update.$set).not.toHaveProperty("feedback");
  });
});

describe("getCompletedInterviewFeedbacks", () => {
  it("requires feedback to exist so no-answer sessions are excluded", async () => {
    toArray.mockResolvedValue([]);
    await getCompletedInterviewFeedbacks(ID);
    expect(find.mock.calls[0][0]).toMatchObject({ status: "completed", feedback: { $exists: true } });
  });
});

describe("scrubSessionResumeCopies", () => {
  it("filters by the user id only and clears just the CV fields", async () => {
    updateMany.mockResolvedValue({ modifiedCount: 3 });
    expect(await scrubSessionResumeCopies(ID)).toBe(3);
    const [filter, update] = updateMany.mock.calls[0];
    expect(Object.keys(filter)).toEqual(["userId"]);
    expect(filter.userId.toString()).toBe(ID);
    expect(update).toEqual({ $set: { resumeText: "", resumeFileName: "" } });
    expect(Object.keys(update)).toEqual(["$set"]);
    expect(updateOne).not.toHaveBeenCalled();
  });
});

describe("practice session settings", () => {
  const base = {
    userId: ID,
    resumeText: "r",
    resumeFileName: "cv.pdf",
    skills: [],
    role: "Dev",
    difficulty: "medium" as const,
    durationMinutes: 30 as const,
    firstQuestion: "Q1",
  };

  it("persists round, mode and adaptive and records the first level when adaptive", async () => {
    await createInterviewSession({ ...base, round: "hr", mode: "practice", adaptive: true });
    const doc = insertOne.mock.calls[0][0];
    expect(doc).toMatchObject({ round: "hr", mode: "practice", adaptive: true });
    expect(doc.turns).toEqual([{ question: "Q1", level: "medium" }]);
  });

  it("leaves settings and level off when not provided", async () => {
    await createInterviewSession(base);
    const doc = insertOne.mock.calls[0][0];
    expect(doc).not.toHaveProperty("round");
    expect(doc).not.toHaveProperty("mode");
    expect(doc.turns).toEqual([{ question: "Q1" }]);
  });

  it("getCompletedSessionScores defaults mode to real", async () => {
    toArray.mockResolvedValue([
      { _id: { toString: () => "a" }, role: "Dev", difficulty: "easy", feedback: { score: 5 }, updatedAt: new Date() },
      { _id: { toString: () => "b" }, role: "Dev", difficulty: "easy", feedback: { score: 6 }, mode: "practice", updatedAt: new Date() },
    ]);
    const out = await getCompletedSessionScores(ID);
    expect(out.map((o) => o.mode)).toEqual(["real", "practice"]);
  });

  it("saveRetry (replaces recordTurnFeedback and setTurnBest) writes the indexed turn fields in one update", async () => {
    updateOne.mockResolvedValue({ matchedCount: 1 });
    const fb = { score: 7, right: ["a"], missing: [], strong: [] };
    const retry = { userId: ID, sessionId: ID, turnIndex: 2, previousAttempts: 2, feedback: fb };
    await saveRetry(retry);
    expect(updateOne.mock.calls[0][1].$set).toMatchObject({ "turns.2.feedback": fb, "turns.2.attempts": 3 });
    expect(updateOne.mock.calls[0][1].$set).not.toHaveProperty("turns.2.bestScore");
    expect(updateOne.mock.calls[0][1].$set).not.toHaveProperty("turns.2.answer");
    await saveRetry({ ...retry, best: { score: 9, answer: "new answer" } });
    expect(updateOne.mock.calls[1][1].$set).toMatchObject({ "turns.2.bestScore": 9, "turns.2.answer": "new answer" });
    // Writes only land on the user's own, still-running session (race with auto-end).
    for (const call of updateOne.mock.calls) {
      expect(call[0]).toMatchObject({ status: "in_progress", userId: expect.anything() });
    }
  });
});
