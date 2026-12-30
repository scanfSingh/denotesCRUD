/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { createAccount } from "../createAccount";

const EMAIL = "ana@example.com";
let fake: ReturnType<typeof createFakeDb>;
const create = (mayCreate = (m: { user: unknown }) => !m.user) => createAccount(fake.db, EMAIL, { name: "Ana" }, mayCreate);

/** The insert reports a duplicate key, after `user` was stored by another request. */
function duplicateOnInsert(user: Record<string, unknown> | null) {
  const collection = fake.db.collection;
  fake.db.collection = (name: string) => ({
    ...collection(name),
    insertOne: async () => {
      if (user) fake.data.users.push(user);
      throw Object.assign(new Error("dup"), { code: 11000 });
    },
  });
}

beforeEach(() => {
  fake = createFakeDb({ users: [] });
});

it("AC-2.1 inserts the address with the given fields and returns the account", async () => {
  const result = await create();
  expect(fake.data.users).toEqual([{ _id: expect.any(ObjectId), email: EMAIL, name: "Ana" }]);
  expect(result).toEqual({ created: fake.data.users[0] });
});

it("AC-2.6 returns the match and writes nothing when it may not create", async () => {
  fake.data.users = [{ _id: new ObjectId(), email: "Ana@example.com" }];
  const result = await create();
  expect(result).toEqual({ created: null, match: { user: fake.data.users[0], exact: false, ambiguous: false } });
  expect(fake.data.users).toHaveLength(1);
});

it("AC-2.6 returns the account another request stored in the meantime", async () => {
  const other = { _id: new ObjectId(), email: EMAIL };
  duplicateOnInsert(other);
  expect(await create()).toMatchObject({ created: null, match: { user: { _id: other._id }, exact: true } });
});

it("AC-2.6 throws when there is still no account, and on any other error", async () => {
  duplicateOnInsert(null);
  await expect(create()).rejects.toThrow();
  fake = createFakeDb({ users: [] });
  fake.state.failOn = (op) => op.method === "insertOne";
  await expect(create()).rejects.toThrow("fake db failure");
});
