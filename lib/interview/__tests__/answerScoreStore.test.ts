const bulkWrite = jest.fn();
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
  default: { connect: async () => ({ db: () => ({ collection: () => ({ bulkWrite, find }) }) }) },
}));

import { ObjectId } from "mongodb";
import { saveAnswerScores, getAnswerScoresForUser, getAnswerScoresForTopic } from "../answerScoreStore";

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
