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
  notes: { updateMany: jest.fn(), deleteMany: jest.fn(), countDocuments: jest.fn() },
  sharedTopics: { updateMany: jest.fn() },
  jobReadyState: { updateOne: jest.fn() },
  subjects: { find: jest.fn(), findOne: jest.fn(), insertOne: jest.fn(), updateOne: jest.fn(), deleteOne: jest.fn() },
};
const reindex = jest.fn();
const addDismissedCvKey = jest.fn();

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: (name: string) => store[name] }) }) },
}));
jest.mock("../stateStore", () => ({ addDismissedCvKey: (...a: unknown[]) => addDismissedCvKey(...a) }));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: (...a: unknown[]) => reindex(...a) }));

import { ObjectId } from "mongodb";
import { sha256Hex } from "../cvPlanner";
import { isCvTopicUnedited } from "../feedbackSection";
import { countUneditedCvCleanup, deleteUneditedCvTopics, ensureCvSubject, insertCvTopic, insertCvTopicsBatch } from "../cvTopicStore";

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
    expect(doc).toMatchObject({ title: "React", source: "cv", cvKey: "react", cvTitleHash: sha256Hex("React"), cvDescriptionHash: sha256Hex("<p>x</p>"), linkedTopics: [] });
    expect(doc.createdAt).toBe(doc.updatedAt);
    expect(doc.userId.toString()).toBe(UID);
  });

  it("stores trimmed text and hashes the stored description, so it counts as unedited", async () => {
    await insertCvTopic(UID, SID, { title: "\u00a0React\u3000", cvKey: "react", html: "\ufeff<p>x</p>\n" });
    const doc = store.topics.insertOne.mock.calls[0][0];
    expect(doc).toMatchObject({ title: "React", description: "<p>x</p>" });
    expect(doc.cvDescriptionHash).toBe(sha256Hex(doc.description));
    expect(isCvTopicUnedited(doc.description, doc.cvDescriptionHash)).toBe(true);
  });

  it("skips a title that trims to empty without writing", async () => {
    expect(await insertCvTopic(UID, SID, { ...input, title: " \u00a0 " })).toEqual({ status: "skipped" });
    expect(store.topics.insertOne).not.toHaveBeenCalled();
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

/** Readable 24-hex id, so `idForms` yields an ObjectId form too. */
const hex = (n: number) => n.toString(16).padStart(24, "0");
const oid = (n: number) => new ObjectId(hex(n));
const strings = (values: unknown[]) => values.map(String);

const ORIG = "<p>orig</p>";
const AT = new Date("2026-01-01T00:00:00.000Z");
const cvDoc = (n: number, description = ORIG, extra: Record<string, unknown> = {}) => ({
  _id: oid(n),
  title: `t${n}`,
  cvKey: `t${n}`,
  cvTitleHash: sha256Hex(`t${n}`),
  description,
  cvDescriptionHash: sha256Hex(ORIG),
  subjectId: oid(900) as unknown,
  linkedTopics: [] as unknown[],
  createdAt: AT,
  updatedAt: AT,
  ...extra,
});

/** `all` is the user's whole topic list as id / parentTopicId pairs. */
function seed(cv: ReturnType<typeof cvDoc>[], all: { _id: ObjectId; parentTopicId?: unknown }[] = cv) {
  store.topics.find.mockImplementation((filter: { source?: string }) => ({
    toArray: async () => (filter.source === "cv" ? cv : all),
  }));
  store.subjects.find.mockReturnValue({ toArray: async () => [{ _id: oid(900) }, { _id: oid(901) }] });
  store.subjects.findOne.mockResolvedValue({ _id: oid(900) });
  store.topics.countDocuments.mockResolvedValue(0);
}

const deletedIds = () => strings(store.topics.deleteMany.mock.calls[0][0]._id.$in);
const writes = () => [
  store.topics.updateMany,
  store.topics.deleteMany,
  store.notes.updateMany,
  store.notes.deleteMany,
  store.sharedTopics.updateMany,
];

describe("deleteUneditedCvTopics", () => {
  it("removes only topics that are as generated, then the empty subject", async () => {
    seed([cvDoc(1), cvDoc(2, "<p>edited</p>")]);
    const res = await deleteUneditedCvTopics(UID);
    expect(res).toEqual({ removed: 1, kept: 1, subjectRemoved: true });
    expect(deletedIds()).toEqual([hex(1)]);
    expect(store.notes.deleteMany).not.toHaveBeenCalled();
    expect(store.subjects.deleteOne).toHaveBeenCalled();
    expect(reindex).toHaveBeenCalledTimes(1);
    expect(reindex).toHaveBeenCalledWith(UID);
  });

  it("writes no topic, note or share and does not re-index when nothing is unedited", async () => {
    seed([cvDoc(2, "<p>edited</p>")]);
    store.topics.countDocuments.mockResolvedValue(1);
    expect(await deleteUneditedCvTopics(UID)).toEqual({ removed: 0, kept: 1, subjectRemoved: false });
    for (const write of writes()) expect(write).not.toHaveBeenCalled();
    expect(store.subjects.deleteOne).not.toHaveBeenCalled();
    expect(reindex).not.toHaveBeenCalled();
  });

  it("deletes descendants at any depth, in both parent id forms, counting CV topics only", async () => {
    const cv = [cvDoc(1)];
    seed(cv, [
      ...cv,
      { _id: oid(10), parentTopicId: hex(1) },
      { _id: oid(11), parentTopicId: oid(10) },
      { _id: oid(12) },
    ]);
    const res = await deleteUneditedCvTopics(UID);
    expect(res).toMatchObject({ removed: 1, kept: 0 });
    expect(deletedIds()).toEqual([hex(1), hex(10), hex(11)]);
    expect(store.topics.deleteMany.mock.calls[0][0]).not.toHaveProperty("source");

    const noteIds = store.notes.deleteMany.mock.calls[0][0].topicId.$in;
    expect(noteIds).toEqual([hex(10), hex(11), oid(10), oid(11)]);
    expect(reindex).toHaveBeenCalledTimes(1);
  });

  it("terminates on a parent cycle and leaves the loop alone", async () => {
    // Topic 1 has a parent in both reads, so it is kept; 2 is as generated.
    const cv = [cvDoc(1, ORIG, { parentTopicId: hex(11) }), cvDoc(2)];
    seed(cv, [...cv, { _id: oid(10), parentTopicId: hex(1) }, { _id: oid(11), parentTopicId: hex(10) }]);
    expect(await deleteUneditedCvTopics(UID)).toMatchObject({ removed: 1, kept: 1 });
    expect(deletedIds()).toEqual([hex(2)]);
    expect(store.notes.deleteMany).not.toHaveBeenCalled();
    expect(strings(store.notes.updateMany.mock.calls[0][0].topicId.$in)).toEqual([hex(2), hex(2)]);
    expect(store.topics.updateMany.mock.calls.filter(([, update]) => update.$unset)).toHaveLength(0);
    expect(strings(store.sharedTopics.updateMany.mock.calls[0][0].topicIds.$in)).toEqual([hex(2)]);
  });

  it("preserves a kept CV topic and its subtree, detaching it only when its parent is deleted", async () => {
    const cv = [cvDoc(1), cvDoc(2, "<p>mine</p>"), cvDoc(3, "<p>mine too</p>")];
    seed(cv, [
      { _id: oid(1) },
      { _id: oid(10), parentTopicId: hex(1) },
      { _id: oid(2), parentTopicId: hex(10) },
      { _id: oid(20), parentTopicId: hex(2) },
      { _id: oid(3) },
      { _id: oid(30), parentTopicId: hex(3) },
    ]);
    const res = await deleteUneditedCvTopics(UID);
    expect(res).toMatchObject({ removed: 1, kept: 2 });
    expect(deletedIds()).toEqual([hex(1), hex(10)]);
    expect(strings(store.notes.deleteMany.mock.calls[0][0].topicId.$in)).toEqual([hex(10), hex(10)]);
    expect(strings(store.notes.updateMany.mock.calls[0][0].topicId.$in)).toEqual([hex(1), hex(1)]);

    const unset = store.topics.updateMany.mock.calls.filter(([, update]) => update.$unset);
    expect(unset).toHaveLength(1);
    expect(strings(unset[0][0]._id.$in)).toEqual([hex(2)]);
    expect(unset[0][1]).toEqual({ $unset: { parentTopicId: "" }, $set: { cvEdited: true } });
  });

  it("keeps renamed, re-filed, linked and detached topics with their subtopics and notes", async () => {
    const cv = [
      cvDoc(1),
      cvDoc(2, ORIG, { title: "T2" }),
      cvDoc(3, ORIG, { subjectId: hex(999) }),
      cvDoc(4, ORIG, { linkedTopics: [oid(50)] }),
      cvDoc(5, ORIG, { cvEdited: true }),
      cvDoc(6, ORIG, { subjectId: hex(901), updatedAt: new Date("2026-02-01") }),
    ];
    seed(cv, [...cv, { _id: oid(20), parentTopicId: hex(2) }]);
    expect(await deleteUneditedCvTopics(UID)).toMatchObject({ removed: 2, kept: 4 });
    expect(deletedIds()).toEqual([hex(1), hex(6)]);
    expect(store.notes.deleteMany).not.toHaveBeenCalled();
    expect(strings(store.notes.updateMany.mock.calls[0][0].topicId.$in)).toEqual([hex(1), hex(6), hex(1), hex(6)]);
    const [subjectFilter, options] = store.subjects.find.mock.calls[0];
    expect(String(subjectFilter.userId)).toBe(UID);
    expect(subjectFilter.source).toBe("cv");
    expect(options).toEqual({ projection: { _id: 1 } });
  });

  it("unattaches notes on removed CV topics, and keeps a nested CV topic", async () => {
    const cv = [cvDoc(1), cvDoc(2), cvDoc(3, ORIG, { parentTopicId: hex(1) })];
    seed(cv, [...cv, { _id: oid(20), parentTopicId: hex(2) }]);
    const res = await deleteUneditedCvTopics(UID);
    expect(res).toMatchObject({ removed: 2, kept: 1 });
    expect(deletedIds()).toEqual([hex(1), hex(2), hex(20)]);

    const [filter, update] = store.notes.updateMany.mock.calls[0];
    expect(filter.topicId.$in).toEqual([hex(1), hex(2), oid(1), oid(2)]);
    expect(update).toEqual({ $set: { topicId: null } });
    expect(store.notes.deleteMany.mock.calls[0][0].topicId.$in).toEqual([hex(20), oid(20)]);
  });

  it("marks kept topics that link to a removed one before pulling the links", async () => {
    const cv = [cvDoc(1), cvDoc(2, ORIG, { linkedTopics: [oid(10)] })];
    seed(cv, [...cv, { _id: oid(10), parentTopicId: hex(1) }]);
    await deleteUneditedCvTopics(UID);

    const [[markFilter, mark], [, pull]] = store.topics.updateMany.mock.calls;
    expect(String(markFilter.userId)).toBe(UID);
    expect(strings(markFilter._id.$in)).toEqual([hex(2)]);
    expect(strings(markFilter.linkedTopics.$in)).toEqual([hex(1), hex(10)]);
    expect(mark).toEqual({ $set: { cvEdited: true } });
    expect(pull).toHaveProperty("$pull.linkedTopics");
  });

  it("pulls every deleted id from links and shares, scoped to the user, with no tombstones", async () => {
    const cv = [cvDoc(1), cvDoc(2, "<p>mine</p>")];
    seed(cv, [{ _id: oid(1) }, { _id: oid(10), parentTopicId: hex(1) }, { _id: oid(2), parentTopicId: hex(1) }]);
    await deleteUneditedCvTopics(UID);

    const [linkFilter, linkUpdate] = store.topics.updateMany.mock.calls.find(([, update]) => update.$pull)!;
    expect(strings(linkFilter.linkedTopics.$in)).toEqual([hex(1), hex(10)]);
    expect(strings(linkUpdate.$pull.linkedTopics.$in)).toEqual([hex(1), hex(10)]);
    const [shareFilter, shareUpdate] = store.sharedTopics.updateMany.mock.calls[0];
    expect(strings(shareFilter.topicIds.$in)).toEqual([hex(1), hex(10)]);
    expect(strings(shareUpdate.$pull.topicIds.$in)).toEqual([hex(1), hex(10)]);
    expect(String(shareFilter.sharedBy)).toBe(UID);

    const filters = [
      ...store.topics.find.mock.calls,
      ...store.topics.updateMany.mock.calls,
      ...store.topics.deleteMany.mock.calls,
      ...store.topics.countDocuments.mock.calls,
      ...store.notes.updateMany.mock.calls,
      ...store.notes.deleteMany.mock.calls,
      ...store.subjects.find.mock.calls,
      ...store.subjects.findOne.mock.calls,
      ...store.subjects.deleteOne.mock.calls,
    ].map(([filter]) => filter);
    for (const filter of filters) expect(String(filter.userId)).toBe(UID);

    expect(addDismissedCvKey).not.toHaveBeenCalled();
    expect(store.jobReadyState.updateOne).not.toHaveBeenCalled();
  });

  it("counts both subjectId forms and keeps the subject while any topic references it", async () => {
    seed([cvDoc(1)]);
    store.topics.countDocuments.mockResolvedValue(1);
    expect(await deleteUneditedCvTopics(UID)).toMatchObject({ subjectRemoved: false });
    expect(store.topics.countDocuments.mock.calls[0][0].subjectId.$in).toEqual([hex(900), oid(900)]);
    expect(store.subjects.deleteOne).not.toHaveBeenCalled();
  });
});

describe("countUneditedCvCleanup", () => {
  it("writes nothing and counts the same ids the delete removes", async () => {
    const cv = [cvDoc(1), cvDoc(2, "<p>mine</p>")];
    seed(cv, [{ _id: oid(1) }, { _id: oid(10), parentTopicId: hex(1) }, { _id: oid(2), parentTopicId: hex(10) }]);
    store.notes.countDocuments.mockResolvedValue(3);
    expect(await countUneditedCvCleanup(UID)).toEqual({ topics: 1, kept: 1, subtopics: 1, notes: 3 });
    for (const write of writes()) expect(write).not.toHaveBeenCalled();
    expect(store.subjects.deleteOne).not.toHaveBeenCalled();
    expect(reindex).not.toHaveBeenCalled();

    const [countFilter] = store.notes.countDocuments.mock.calls[0];
    expect(String(countFilter.userId)).toBe(UID);
    await deleteUneditedCvTopics(UID);
    expect(store.notes.deleteMany.mock.calls[0][0]).toEqual(countFilter);
    expect(deletedIds()).toEqual([hex(1), hex(10)]);
  });

  it("does not query notes when there are no descendants", async () => {
    seed([cvDoc(1)]);
    expect(await countUneditedCvCleanup(UID)).toEqual({ topics: 1, kept: 0, subtopics: 0, notes: 0 });
    expect(store.notes.countDocuments).not.toHaveBeenCalled();
  });
});

describe("deleteUneditedCvTopics with interview feedback", () => {
  const FEEDBACK = "<hr><h2>Interview feedback</h2><h3>Mock interview, 28 Nov 2026 (ref aaaaaaaaaaaa)</h3><p>Average score 4/10 across 1 answer.</p><ul><li><p>Feedback: x</p></li></ul>";

  it("deletes a topic whose only change is the appended feedback and keeps one whose own text was edited", async () => {
    seed([cvDoc(1, ORIG + FEEDBACK, { cvFeedbackHash: sha256Hex(ORIG + FEEDBACK) }), cvDoc(2, "<p>mine</p>" + FEEDBACK), cvDoc(3, "<p>mine</p>")]);
    store.topics.countDocuments.mockResolvedValue(2);
    const res = await deleteUneditedCvTopics(UID);
    expect(res).toMatchObject({ removed: 1, kept: 2 });
    expect(deletedIds()).toEqual([hex(1)]);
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
