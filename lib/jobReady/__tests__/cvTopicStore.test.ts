/** @jest-environment node */
const store: Record<string, Record<string, jest.Mock>> = {
  topics: {
    findOne: jest.fn(),
    insertOne: jest.fn(),
    find: jest.fn(),
    updateMany: jest.fn(),
    deleteMany: jest.fn(),
    countDocuments: jest.fn(),
  },
  subjects: { findOne: jest.fn(), insertOne: jest.fn(), updateOne: jest.fn(), deleteOne: jest.fn() },
};
const reindex = jest.fn();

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
  default: { connect: async () => ({ db: () => ({ collection: (name: string) => store[name] }) }) },
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: (...a: unknown[]) => reindex(...a) }));

import { sha256Hex } from "../cvPlanner";
import { deleteUneditedCvTopics, ensureCvSubject, insertCvTopic, insertCvTopicsBatch } from "../cvTopicStore";

const UID = "507f1f77bcf86cd799439011";
const SID = "507f1f77bcf86cd799439012";

beforeEach(() => {
  jest.resetAllMocks();
  store.topics.insertOne.mockResolvedValue({ insertedId: { toString: () => "newid" } });
  store.topics.findOne.mockResolvedValue(null);
});

describe("ensureCvSubject", () => {
  it("upserts atomically on { userId, source: cv } and returns the found subject", async () => {
    store.subjects.updateOne.mockResolvedValue({ upsertedCount: 0 });
    store.subjects.findOne.mockResolvedValue({ _id: { toString: () => "existing" } });
    expect(await ensureCvSubject(UID)).toBe("existing");
    expect(store.subjects.insertOne).not.toHaveBeenCalled();
    const [filter, update, opts] = store.subjects.updateOne.mock.calls[0];
    expect(filter).toMatchObject({ source: "cv" });
    expect(filter.userId.toString()).toBe(UID);
    expect(update.$setOnInsert).toMatchObject({ title: "From my CV", source: "cv" });
    expect(update.$setOnInsert.userId.toString()).toBe(UID);
    expect(opts).toEqual({ upsert: true });
    expect(store.subjects.findOne.mock.calls[0][1]).toEqual({ sort: { _id: 1 } });
  });

  it("two concurrent first calls resolve to the same subject id", async () => {
    store.subjects.updateOne.mockResolvedValue({ upsertedCount: 1 });
    store.subjects.findOne.mockResolvedValue({ _id: { toString: () => "sub1" } });
    const ids = await Promise.all([ensureCvSubject(UID), ensureCvSubject(UID)]);
    expect(ids).toEqual(["sub1", "sub1"]);
    expect(store.subjects.insertOne).not.toHaveBeenCalled();
  });

  it("throws when the subject cannot be found after the upsert", async () => {
    store.subjects.updateOne.mockResolvedValue({});
    store.subjects.findOne.mockResolvedValue(null);
    await expect(ensureCvSubject(UID)).rejects.toThrow();
  });
});

describe("insertCvTopic", () => {
  const input = { title: "React", cvKey: "react", html: "<p>x</p>" };

  it("inserts a normal user topic with source, cvKey and hash", async () => {
    const res = await insertCvTopic(UID, SID, input);
    expect(res).toEqual({ status: "inserted", topicId: "newid" });
    const doc = store.topics.insertOne.mock.calls[0][0];
    expect(doc).toMatchObject({ title: "React", source: "cv", cvKey: "react", cvDescriptionHash: sha256Hex("<p>x</p>"), linkedTopics: [] });
    expect(doc.userId.toString()).toBe(UID);
  });

  it("never overwrites an existing cvKey", async () => {
    store.topics.findOne.mockResolvedValue({ _id: "t" });
    expect(await insertCvTopic(UID, SID, input)).toEqual({ status: "exists" });
    expect(store.topics.insertOne).not.toHaveBeenCalled();
    expect(store.topics.findOne.mock.calls[0][0]).toMatchObject({ source: "cv", cvKey: "react" });
  });

  it("skips tombstoned keys", async () => {
    expect(await insertCvTopic(UID, SID, input, ["react"])).toEqual({ status: "skipped" });
    expect(store.topics.insertOne).not.toHaveBeenCalled();
  });

  it("treats a unique index collision as exists", async () => {
    store.topics.insertOne.mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 }));
    expect(await insertCvTopic(UID, SID, input)).toEqual({ status: "exists" });
  });
});

describe("insertCvTopicsBatch", () => {
  it("re-indexes once for the whole batch and only adds new keys", async () => {
    store.topics.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: "dupe" }).mockResolvedValueOnce(null);
    const res = await insertCvTopicsBatch(
      UID,
      SID,
      [
        { title: "A", cvKey: "a", html: "<p>a</p>" },
        { title: "B", cvKey: "b", html: "<p>b</p>" },
        { title: "C", cvKey: "c", html: "<p>c</p>" },
        { title: "D", cvKey: "d", html: "<p>d</p>" },
      ],
      ["d"]
    );
    expect(res.map((r) => r.status)).toEqual(["inserted", "exists", "inserted", "skipped"]);
    expect(reindex).toHaveBeenCalledTimes(1);
    expect(reindex).toHaveBeenCalledWith(UID);
  });

  it("does not re-index when nothing was inserted", async () => {
    store.topics.findOne.mockResolvedValue({ _id: "dupe" });
    await insertCvTopicsBatch(UID, SID, [{ title: "A", cvKey: "a", html: "<p>a</p>" }]);
    expect(reindex).not.toHaveBeenCalled();
  });
});

describe("deleteUneditedCvTopics", () => {
  const doc = (id: string, description: string, hash: string) => ({
    _id: { toString: () => id },
    title: id,
    cvKey: id,
    description,
    cvDescriptionHash: hash,
  });

  it("removes only topics whose description still matches the hash, then the empty subject", async () => {
    store.topics.find.mockReturnValue({
      toArray: async () => [doc("t1", "<p>a</p>", sha256Hex("<p>a</p>")), doc("t2", "<p>edited</p>", sha256Hex("<p>orig</p>"))],
    });
    store.subjects.findOne.mockResolvedValue({ _id: "subj" });
    store.topics.countDocuments.mockResolvedValue(0);
    const res = await deleteUneditedCvTopics(UID);
    expect(res).toEqual({ removed: 1, kept: 1, subjectRemoved: true });
    const del = store.topics.deleteMany.mock.calls[0][0];
    expect(del._id.$in.map((i: { id: string }) => i.id)).toEqual(["t1"]);
    expect(del.userId.toString()).toBe(UID);
    expect(store.subjects.deleteOne).toHaveBeenCalled();
    expect(reindex).toHaveBeenCalledTimes(1);
  });

  it("keeps the subject when topics remain", async () => {
    store.topics.find.mockReturnValue({ toArray: async () => [doc("t2", "<p>edited</p>", sha256Hex("<p>orig</p>"))] });
    store.subjects.findOne.mockResolvedValue({ _id: "subj" });
    store.topics.countDocuments.mockResolvedValue(1);
    expect(await deleteUneditedCvTopics(UID)).toEqual({ removed: 0, kept: 1, subjectRemoved: false });
    expect(store.topics.deleteMany).not.toHaveBeenCalled();
    expect(reindex).not.toHaveBeenCalled();
  });
});

describe("deleteUneditedCvTopics with interview feedback", () => {
  const ORIG = "<p>orig</p>";
  const FEEDBACK = "<hr><h2>Interview feedback</h2><h3>Mock interview, 28 Nov 2026 (ref aaaaaaaaaaaa)</h3><p>Average score 4/10 across 1 answer.</p><ul><li><p>Feedback: x</p></li></ul>";
  const doc = (id: string, description: string) => ({
    _id: { toString: () => id },
    title: id,
    cvKey: id,
    description,
    cvDescriptionHash: sha256Hex(ORIG),
  });

  it("deletes a topic whose only change is the appended feedback and keeps one whose own text was edited", async () => {
    store.topics.find.mockReturnValue({
      toArray: async () => [
        doc("onlyFeedback", ORIG + FEEDBACK),
        doc("editedWithFeedback", "<p>mine</p>" + FEEDBACK),
        doc("edited", "<p>mine</p>"),
      ],
    });
    store.subjects.findOne.mockResolvedValue({ _id: "subj" });
    store.topics.countDocuments.mockResolvedValue(2);
    const res = await deleteUneditedCvTopics(UID);
    expect(res).toMatchObject({ removed: 1, kept: 2 });
    const del = store.topics.deleteMany.mock.calls[0][0];
    expect(del._id.$in.map((i: { id: string }) => i.id)).toEqual(["onlyFeedback"]);
  });
});

describe("listCvTopicsForMatching", () => {
  it("is scoped by user and source, returns id, title and cvKey in order", async () => {
    const toArray = async () => [
      { _id: { toString: () => "a" }, title: "React", cvKey: "react" },
      { _id: { toString: () => "b" }, title: "Legacy", cvKey: undefined },
    ];
    const sort = jest.fn(() => ({ toArray }));
    store.topics.find.mockReturnValue({ sort });
    const { listCvTopicsForMatching } = await import("../cvTopicStore");
    expect(await listCvTopicsForMatching(UID)).toEqual([{ id: "a", title: "React", cvKey: "react" }]);
    const [filter] = store.topics.find.mock.calls[0];
    expect(filter.userId.toString()).toBe(UID);
    expect(filter.source).toBe("cv");
    expect(sort).toHaveBeenCalledWith({ _id: 1 });
  });
});
