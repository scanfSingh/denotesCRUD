/** @jest-environment node */
import { ObjectId } from "mongodb";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { planMerges, run, parseArgs } = require("../merge-duplicate-share-records");

type Doc = Record<string, any>;

const U1 = new ObjectId("507f1f77bcf86cd799439011");
const U2 = new ObjectId("507f1f77bcf86cd799439022");
const A = new ObjectId("507f1f77bcf86cd7994390aa");
const B = new ObjectId("507f1f77bcf86cd7994390bb");
const C = new ObjectId("507f1f77bcf86cd7994390cc");
const S1 = new ObjectId("507f1f77bcf86cd799439101");
const S2 = new ObjectId("507f1f77bcf86cd799439102");
const S3 = new ObjectId("507f1f77bcf86cd799439103");
const day = (n: number) => new Date(Date.UTC(2026, 0, n));

let docs: Doc[];
let calls: string[];
let beforeDelete: () => void;
let log: jest.Mock;

const same = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? a.map(String).join() === b.map(String).join() : String(a ?? null) === String(b);

const collection = {
  // returns copies, like a real read
  find: () => {
    calls.push("find");
    return { toArray: async () => docs.map((d) => ({ ...d, topicIds: d.topicIds && [...d.topicIds] })) };
  },
  updateOne: async (filter: Doc, update: Doc) => {
    calls.push("updateOne");
    const doc = docs.find((d) => same(d._id, filter._id));
    if (!doc) return { matchedCount: 0 };
    for (const id of update.$addToSet.topicIds.$each) {
      if (!(doc.topicIds ??= []).some((v: unknown) => same(v, id))) doc.topicIds.push(id);
    }
    return { matchedCount: 1 };
  },
  deleteOne: async (filter: Doc) => {
    calls.push("deleteOne");
    beforeDelete();
    const i = docs.findIndex((d) => same(d._id, filter._id) && same(d.topicIds, filter.topicIds));
    if (i === -1) return { deletedCount: 0 };
    docs.splice(i, 1);
    return { deletedCount: 1 };
  },
};

const record = (_id: ObjectId, createdAt: Date, topicIds: ObjectId[], sharedWith = U2) => ({
  _id,
  sharedBy: U1,
  sharedWith,
  createdAt,
  topicIds,
});
const topicsOf = (id: ObjectId) => docs.find((d) => same(d._id, id))!.topicIds.map(String).sort();
const ids = () => docs.map((d) => String(d._id)).sort();
const merge = (apply: boolean) => run({ collection, apply, log });

beforeEach(() => {
  calls = [];
  beforeDelete = () => {};
  log = jest.fn();
  // the oldest record (S2) is deliberately not first
  docs = [record(S1, day(2), [A, B]), record(S2, day(1), [A]), record(S3, day(3), [C])];
});

describe("planMerges", () => {
  it("keeps the earliest record, ties by id, and ignores single records", () => {
    const [plan, ...rest] = planMerges([...docs, record(new ObjectId(), day(1), [A], U1)]);
    expect(rest).toEqual([]);
    expect(plan.keeper._id).toBe(S2);
    expect(plan.extras.map((e: Doc) => e._id)).toEqual([S1, S3]);
    expect(planMerges([record(S2, day(1), []), record(S1, day(1), [])])[0].keeper._id).toBe(S1);
  });
});

describe("run", () => {
  it("writes nothing without apply", async () => {
    const before = JSON.stringify(docs);
    await merge(false);
    expect(calls).toEqual(["find"]);
    expect(JSON.stringify(docs)).toBe(before);
    expect(log.mock.calls.join("\n")).toContain(`keep ${S2}`);
  });

  it("leaves the oldest record with the union, and a second run is a no-op", async () => {
    expect(await merge(true)).toEqual({ removed: [String(S1), String(S3)], skipped: [] });
    expect(ids()).toEqual([String(S2)]);
    expect(topicsOf(S2)).toEqual([A, B, C].map(String));

    calls = [];
    expect(await merge(true)).toEqual({ removed: [], skipped: [] });
    expect(calls).toEqual(["find"]);
  });

  it("does not remove a record that changed after it was read", async () => {
    const late = new ObjectId();
    beforeDelete = () => {
      const s3 = docs.find((d) => d._id === S3);
      if (s3 && s3.topicIds.length === 1) s3.topicIds.push(late);
    };
    const result = await merge(true);
    expect(result.removed).toEqual([String(S1)]);
    expect(result.skipped).toEqual([{ shareId: String(S3), reason: "changed or gone; run again" }]);
    expect(ids()).toEqual([String(S2), String(S3)]);

    await merge(true);
    expect(ids()).toEqual([String(S2)]);
    expect(topicsOf(S2)).toEqual([A, B, C, late].map(String).sort());
  });

  it("skips the pair when the kept record is gone", async () => {
    const find = collection.find();
    const snapshot = await find.toArray();
    docs = docs.filter((d) => d._id !== S2);
    calls = [];
    const result = await run({ collection: { ...collection, find: () => ({ toArray: async () => snapshot }) }, apply: true, log });
    expect(result.skipped).toHaveLength(1);
    expect(result.removed).toEqual([]);
    expect(calls).toEqual(["updateOne"]);
    expect(ids()).toEqual([String(S1), String(S3)]);
  });
});

describe("parseArgs", () => {
  it("defaults to a dry run and rejects bad arguments", () => {
    expect(parseArgs([])).toEqual({ apply: false, user: null });
    expect(parseArgs(["--user", String(U1), "--apply"])).toEqual({ apply: true, user: String(U1) });
    expect(() => parseArgs(["--user"])).toThrow("24 character");
    expect(() => parseArgs(["--aply"])).toThrow("Unknown argument");
  });
});
