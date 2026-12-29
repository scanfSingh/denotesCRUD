const bulkWrite = jest.fn();
const countDocuments = jest.fn().mockResolvedValue(0);
const toArray = jest.fn().mockResolvedValue([]);
const limit = jest.fn(() => ({ toArray }));
const sort = jest.fn(() => ({ limit }));
const find = jest.fn((..._a: unknown[]) => ({ sort }));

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
  default: { connect: async () => ({ db: () => ({ collection: () => ({ bulkWrite, find, countDocuments }) }) }) },
}));

import { ObjectId } from "mongodb";
import { saveAnswerScores, getAnswerScoresForUser, getAnswerScoresForTopic, countAnswerScoresForUser } from "../answerScoreStore";

const UID = "507f1f77bcf86cd799439011";
const SID = "507f1f77bcf86cd799439012";

beforeEach(() => jest.clearAllMocks());

describe("answerScoreStore", () => {
  it("upserts idempotently per session/turn with the user scoped as ObjectId", async () => {
    await saveAnswerScores(UID, SID, [
      { turnIndex: 0, question: "Q", answer: "A", topic: "React", topicKey: "react", score: 5 },
    ]);
    const op = bulkWrite.mock.calls[0][0][0].updateOne;
    expect(op.upsert).toBe(true);
    expect(op.filter.userId).toBeInstanceOf(ObjectId);
    expect(op.filter).toMatchObject({ turnIndex: 0 });
    expect(op.update.$setOnInsert).toMatchObject({ topic: "React", score: 5 });
  });

  it("does nothing for an empty list", async () => {
    await saveAnswerScores(UID, SID, []);
    expect(bulkWrite).not.toHaveBeenCalled();
  });

  it("filters reads by userId", async () => {
    await getAnswerScoresForUser(UID);
    expect(find.mock.calls[0][0]).toMatchObject({ userId: expect.any(ObjectId) });
    await getAnswerScoresForTopic(UID, "react");
    expect(find.mock.calls[1][0]).toMatchObject({ userId: expect.any(ObjectId), topicKey: "react" });
  });
});

describe("answerScoreStore feedback fields", () => {
  it("stores feedback and tip via $setOnInsert only, so a retry never overwrites", async () => {
    await saveAnswerScores(UID, SID, [
      { turnIndex: 1, question: "Q", answer: "A", topic: "React", topicKey: "react", score: 3, feedback: "F", tip: "T" },
      { turnIndex: 2, question: "Q", answer: "A", topic: "SQL", topicKey: "sql", score: 8 },
    ]);
    const ops = bulkWrite.mock.calls[0][0].map((o: { updateOne: unknown }) => o.updateOne) as {
      update: Record<string, Record<string, unknown>>;
    }[];
    expect(ops[0].update.$setOnInsert).toMatchObject({ feedback: "F", tip: "T" });
    expect(Object.keys(ops[0].update)).toEqual(["$setOnInsert"]);
    expect(ops[1].update.$setOnInsert).not.toHaveProperty("feedback");
    expect(ops[1].update.$setOnInsert).not.toHaveProperty("tip");
  });

  it("reads one session's rows scoped by user and session, in turn order", async () => {
    const { getAnswerScoresForSession } = await import("../answerScoreStore");
    const sortOnly = jest.fn(() => ({ toArray }));
    find.mockReturnValueOnce({ sort: sortOnly } as never);
    await getAnswerScoresForSession(UID, SID);
    const filter = find.mock.calls[0][0] as { userId: ObjectId; sessionId: ObjectId };
    expect(filter.userId).toBeInstanceOf(ObjectId);
    expect(String(filter.userId)).toBe(UID);
    expect(String(filter.sessionId)).toBe(SID);
    expect(sortOnly).toHaveBeenCalledWith({ turnIndex: 1 });
  });
});

describe("answerScoreStore practice mode", () => {
  const score = { turnIndex: 0, question: "Q", answer: "A", topic: "React", topicKey: "react", score: 5 };
  const written = () => bulkWrite.mock.calls[0][0][0].updateOne.update.$setOnInsert;

  it("writes mode practice when asked and real by default", async () => {
    await saveAnswerScores(UID, SID, [score], "practice");
    expect(written().mode).toBe("practice");
    bulkWrite.mockClear();
    await saveAnswerScores(UID, SID, [score]);
    expect(written().mode).toBe("real");
  });

  it("adds the practice exclusion to find only with realOnly", async () => {
    await getAnswerScoresForUser(UID, 200, { realOnly: true });
    expect(find.mock.calls[0][0]).toMatchObject({ mode: { $ne: "practice" } });
    await getAnswerScoresForUser(UID);
    expect(find.mock.calls[1][0]).not.toHaveProperty("mode");
  });

  it("adds the practice exclusion to countDocuments only with realOnly", async () => {
    await countAnswerScoresForUser(UID, { realOnly: true });
    expect(countDocuments.mock.calls[0][0]).toMatchObject({ mode: { $ne: "practice" } });
    await countAnswerScoresForUser(UID);
    expect(countDocuments.mock.calls[1][0]).not.toHaveProperty("mode");
  });
});

describe("answerScoreStore excluded interviews", () => {
  const score = { turnIndex: 0, question: "Q", answer: "A", topic: "React", topicKey: "react", score: 5 };
  const written = () => bulkWrite.mock.calls[0][0][0].updateOne.update.$setOnInsert;

  it("stores the exclusion only when asked", async () => {
    await saveAnswerScores(UID, SID, [score], "real", { excludedFromVerdict: true });
    expect(written()).toMatchObject({ mode: "real", excludedFromVerdict: true });
    bulkWrite.mockClear();
    await saveAnswerScores(UID, SID, [score]);
    expect(written()).not.toHaveProperty("excludedFromVerdict");
  });

  it("realOnly also skips excluded answers in the question count and skills", async () => {
    await getAnswerScoresForUser(UID, 200, { realOnly: true });
    expect(find.mock.calls[0][0]).toMatchObject({ excludedFromVerdict: { $ne: true } });
    await countAnswerScoresForUser(UID, { realOnly: true });
    expect(countDocuments.mock.calls[0][0]).toMatchObject({ excludedFromVerdict: { $ne: true } });
    await getAnswerScoresForUser(UID);
    expect(find.mock.calls[1][0]).not.toHaveProperty("excludedFromVerdict");
  });
});
