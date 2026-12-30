/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));
let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: async () => ({ db: () => fake.db }) } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { addressKey } from "@/lib/security/addressKey";
import { resetAuthRateLimitForTests } from "@/lib/security/authRateLimit";
import { createAccount } from "../createAccount";

const EMAIL = "ana@example.com";
const NOW = new Date("2026-12-20T10:00:00Z");
const KEY = `account-claim:${addressKey(EMAIL)}`;
const MINUTES_15 = 15 * 60_000;
const create = (email = EMAIL, mayCreate = (m: { user: unknown }) => !m.user) =>
  createAccount(fake.db, email, { name: "Ana" }, mayCreate);
const reservations = () => fake.data.auth_rate_limits ?? [];
const fail = (collection: string, method: string) => {
  fake.state.failOn = (op) => op.collection === collection && op.method === method;
};

/** Another request stores `user` just before the insert of this one. */
function storedBeforeInsert(user: Record<string, unknown> | null) {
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
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW });
  resetAuthRateLimitForTests();
  fake = createFakeDb({ users: [] }, { strictIds: true });
});
afterEach(() => {
  jest.useRealTimers();
});

it("AC-2.1 inserts the address with the given fields and returns the account", async () => {
  const result = await create();
  expect(fake.data.users).toEqual([{ _id: expect.any(ObjectId), email: EMAIL, name: "Ana" }]);
  expect(result).toEqual({ created: fake.data.users[0] });
  expect(reservations()).toEqual([]);
});

it("AC-2.6 returns the match, adds no account and keeps no reservation when it may not create", async () => {
  fake.data.users = [{ _id: new ObjectId(), email: EMAIL }];
  const result = await create();
  expect(result).toEqual({ created: null, match: { user: fake.data.users[0], exact: true, ambiguous: false } });
  expect(fake.data.users).toHaveLength(1);
  expect(reservations()).toEqual([]);
});

it("AC-2.6 returns the account another request stored in the meantime", async () => {
  const other = { _id: new ObjectId(), email: EMAIL };
  storedBeforeInsert(other);
  expect(await create()).toMatchObject({ created: null, match: { user: { _id: other._id }, exact: true } });
  expect(reservations()).toEqual([]);
});

it("AC-2.6 throws when a duplicate is reported and there is still no account", async () => {
  storedBeforeInsert(null);
  await expect(create()).rejects.toThrow();
});

it.each([
  ["the same address", EMAIL],
  ["another letter case", "ANA@Example.com"],
])("AC-5.1 AC-5.3 requests at the same moment create one account: %s", async (_n, second) => {
  const results = await Promise.all([create(), create(second), create()]);
  expect(fake.data.users).toHaveLength(1);
  expect(results.filter((r) => r.created)).toHaveLength(1);
  for (const r of results) if (!r.created) expect(r.match.user?._id).toEqual(fake.data.users[0]._id);
  expect(reservations()).toEqual([]);
});

it("AC-5.1 looks up the account after reserving", async () => {
  await create();
  const steps = fake.ops.filter((op) => op.method !== "createIndex").map((op) => `${op.collection}.${op.method}`);
  expect(steps).toEqual(["auth_rate_limits.findOneAndUpdate", "users.find", "users.insertOne", "auth_rate_limits.deleteOne"]);
});

it("AC-5.1 reserves again when two requests create the reservation at once", async () => {
  const collection = fake.db.collection;
  let first = true;
  fake.db.collection = (name: string) => {
    const col = collection(name);
    return {
      ...col,
      findOneAndUpdate: async (...a: unknown[]) => {
        if (first) {
          first = false;
          throw Object.assign(new Error("dup"), { code: 11000 });
        }
        return (col as any).findOneAndUpdate(...a);
      },
    };
  };
  expect((await create()).created).not.toBeNull();
});

it("AC-5.4 keeps the reservation after a failed insert, and the next try uses the same id", async () => {
  fail("users", "insertOne");
  await expect(create()).rejects.toThrow("fake db failure");
  expect(reservations()).toEqual([
    { _id: KEY, key: KEY, userId: expect.any(ObjectId), expiresAt: new Date(NOW.getTime() + MINUTES_15) },
  ]);
  expect(JSON.stringify(reservations())).not.toContain(EMAIL);
  const { userId } = reservations()[0];

  jest.setSystemTime(NOW.getTime() + 60_000);
  await expect(create()).rejects.toThrow();
  expect(reservations()[0]).toMatchObject({ userId, expiresAt: new Date(NOW.getTime() + 60_000 + MINUTES_15) });

  fake.state.failOn = null;
  await create();
  expect(fake.data.users.map((u) => u._id)).toEqual([userId]);
  expect(reservations()).toEqual([]);
});

it("AC-5.4 a failed release does not matter: the next request finds the account and releases", async () => {
  fail("auth_rate_limits", "deleteOne");
  expect((await create()).created).not.toBeNull();
  expect(reservations()).toHaveLength(1);
  expect(mockLogError).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(mockLogError.mock.calls)).not.toContain(EMAIL);

  fake.state.failOn = null;
  expect(await create()).toMatchObject({ created: null, match: { user: { _id: fake.data.users[0]._id } } });
  expect(fake.data.users).toHaveLength(1);
  expect(reservations()).toEqual([]);
});

it("AC-5.3 keeps the reservation while no account has exactly this address", async () => {
  fake.data.users = [{ _id: new ObjectId(), email: EMAIL.toUpperCase(), emailVerified: true }];
  expect(await createAccount(fake.db, EMAIL, {}, (m) => !m.user)).toMatchObject({ created: null });
  const [kept] = reservations();
  const { created } = await createAccount(fake.db, EMAIL, {}, (m) => !m.exact);
  expect(created?._id).toEqual(kept.userId);
  expect(reservations()).toEqual([]);
});

it("AC-5.4 releases only its own reservation", async () => {
  const other = { _id: KEY, key: KEY, userId: new ObjectId(), expiresAt: NOW };
  const collection = fake.db.collection;
  fake.db.collection = (name: string) => {
    const col = collection(name);
    if (name !== "users") return col;
    return {
      ...col,
      insertOne: async (doc: Record<string, unknown>) => {
        fake.data.auth_rate_limits = [other];
        return col.insertOne(doc);
      },
    };
  };
  await create();
  expect(reservations()).toEqual([other]);
});

it("AC-5.4 creates nothing when the reservation cannot be stored", async () => {
  fail("auth_rate_limits", "findOneAndUpdate");
  await expect(create()).rejects.toThrow();
  expect(fake.data.users).toEqual([]);
});
