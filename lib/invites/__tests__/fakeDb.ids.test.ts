/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));

import { ObjectId } from "mongodb";
import { createFakeDb } from "../__testutils__/fakeDb";

it("AC-5.1 the test database reports a duplicate for an _id that exists, on insert and upsert", async () => {
  const _id = new ObjectId();
  const fake = createFakeDb({ things: [{ _id, n: 1 }] }, { strictIds: true });
  const things = fake.db.collection("things");
  await expect(things.insertOne({ _id: new ObjectId(String(_id)) })).rejects.toMatchObject({ code: 11000 });
  await expect(things.updateOne({ _id, n: 2 }, { $set: { a: 1 } }, { upsert: true })).rejects.toMatchObject({ code: 11000 });
  await expect(things.findOneAndUpdate({ _id, n: 2 }, { $set: { a: 1 } }, { upsert: true })).rejects.toMatchObject({ code: 11000 });
  expect(fake.data.things).toEqual([{ _id, n: 1 }]);
  await things.insertOne({ n: 2 });
  expect(fake.data.things).toHaveLength(2);
});
