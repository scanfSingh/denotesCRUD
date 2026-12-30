/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
import { ObjectId } from "mongodb";
import { createFakeDb, matches } from "../__testutils__/fakeDb";

const HEX = "a".repeat(24);
const id = new ObjectId(HEX);
const strict = { strictIds: true };
const doc = { id, sid: HEX, tags: ["x", "y"], none: null, deep: { n: 2, at: new Date(5) }, name: "Ann" };

it.each<[string, object, boolean]>([
  ["an id is not its string", { id: HEX }, false],
  ["a string is not its id", { sid: id }, false],
  ["the same id", { id: new ObjectId(HEX) }, true],
  ["null matches null", { none: null }, true],
  ["null matches a missing field", { missing: null }, true],
  ["null does not match a value", { name: null }, false],
  ["one element", { tags: "x" }, true],
  ["the whole array", { tags: ["x", "y"] }, true],
  ["part of an array", { tags: ["x"] }, false],
  ["another order", { tags: ["y", "x"] }, false],
  ["dotted path", { "deep.n": { $gt: 1, $lte: 2 } }, true],
  ["dates", { "deep.at": { $lt: new Date(5) } }, false],
  ["$lt on a missing field", { missing: { $lt: 5 } }, false],
  ["$exists on null", { none: { $exists: true } }, true],
  ["$exists on a missing field", { missing: { $exists: false } }, true],
  ["$in with null", { missing: { $in: [null, 1] } }, true],
  ["$nin with null", { missing: { $nin: [null] } }, false],
  ["$ne on an array", { tags: { $ne: "x" } }, false],
  ["a regular expression", { name: /^ann$/i }, true],
  ["regular expressions in $in", { name: { $in: [/^ANN$/i] } }, true],
  ["$or", { $or: [{ name: "x" }, { sid: HEX }] }, true],
])("query: %s", (_n, filter, expected) => {
  expect(matches(doc, filter, strict)).toBe(expected);
});

it("treats an id and its string as equal unless strictIds is set", () => {
  expect(matches(doc, { id: HEX })).toBe(true);
});

it("throws for an operator it does not know", async () => {
  expect(() => matches(doc, { name: { $size: 1 } })).toThrow("unsupported query operator $size");
  expect(() => matches(doc, { $nor: [] })).toThrow("unsupported query operator $nor");
  const { db } = createFakeDb({ t: [{ _id: id }] });
  await expect(db.collection("t").updateOne({ _id: id }, { $rename: { a: "b" } })).rejects.toThrow("unsupported update op $rename");
});

it("updates: dotted $set, $inc and $unset, $pull, and nothing for a missing field", async () => {
  const { db, data } = createFakeDb({ t: [{ _id: id, list: [new ObjectId(HEX), HEX], c: { n: 1, x: 1 } }] }, strict);
  await db.collection("t").updateMany({ _id: id }, { $inc: { "c.n": 1 }, $unset: { "c.x": "", "gone.x": "" }, $set: { "d.e": 1 }, $pull: { list: id, nothing: 1 } });
  expect(data.t).toEqual([{ _id: id, list: [HEX], c: { n: 2 }, d: { e: 1 } }]);
});

it("$setOnInsert applies only to an upsert, and findOneAndUpdate returns what was asked for", async () => {
  const { db, data } = createFakeDb();
  const col = db.collection("t");
  const update = { $inc: { n: 1 }, $setOnInsert: { first: 1 } };
  expect(await col.updateOne({ k: "a" }, update)).toMatchObject({ matchedCount: 0 });
  expect(data.t).toEqual([]);
  expect(await col.findOneAndUpdate({ k: "a" }, update, { upsert: true, returnDocument: "after" })).toMatchObject({ k: "a", n: 1, first: 1 });
  data.t[0].first = 9;
  expect(await col.findOneAndUpdate({ k: "a" }, update)).toMatchObject({ n: 1 });
  expect(data.t).toEqual([expect.objectContaining({ n: 2, first: 9 })]);
});

it("keeps its own copy of what it is given and gives out", async () => {
  const seed = { _id: id, deep: { n: 1 } };
  const { db, data } = createFakeDb({ t: [seed] });
  (await db.collection("t").findOne({})).deep.n = 5;
  await db.collection("t").updateOne({}, { $set: { "deep.n": 2 } });
  expect(seed.deep.n).toBe(1);
  expect(data.t[0].deep.n).toBe(2);
});
