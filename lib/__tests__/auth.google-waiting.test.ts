/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("next-auth", () => ({ __esModule: true, default: () => ({ auth: jest.fn() }), CredentialsSignin: class extends Error {} }));
jest.mock("next-auth/providers/credentials", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("next-auth/providers/google", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: jest.fn() } }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn() } }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { social: { invites: false } } }));
jest.mock("next/headers", () => ({ cookies: async () => ({ get: jest.fn(), delete: jest.fn(), set: jest.fn() }) }));

let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => fake.db }) },
}));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { authOptions } from "../auth";

const EMAIL = "owner@x.com";
const run = async () => {
  const user: any = { email: EMAIL, name: "G", image: "i" };
  const ok = await (authOptions.callbacks.signIn as any)({
    user,
    account: { provider: "google", providerAccountId: "pid" },
  });
  return { ok, user };
};
const methods = (m: string) => fake.ops.filter((o) => o.method === m);

it("creates a verified Google user when none exists", async () => {
  fake = createFakeDb({ users: [] });
  const { ok, user } = await run();
  expect(ok).toBe(true);
  expect(fake.data.users).toHaveLength(1);
  expect(fake.data.users[0]).toMatchObject({ emailVerified: true, provider: "google" });
  expect(user.id).toBe(fake.data.users[0]._id.toString());
});

it("keeps linking for a verified password user (same _id)", async () => {
  const _id = new ObjectId();
  fake = createFakeDb({ users: [{ _id, email: EMAIL, password: "h", emailVerified: true }] });
  const { user } = await run();
  expect(user.id).toBe(_id.toString());
  expect(methods("deleteOne")).toHaveLength(0);
  expect(methods("insertOne")).toHaveLength(0);
});

it("keeps the _id of a waiting account without a password", async () => {
  const _id = new ObjectId();
  fake = createFakeDb({ users: [{ _id, email: EMAIL, emailVerified: false }] });
  const { user } = await run();
  expect(user.id).toBe(_id.toString());
  expect(methods("deleteOne")).toHaveLength(0);
});

it("AC-2.9 replaces a waiting account that has a password with a new confirmed Google user", async () => {
  const _id = new ObjectId();
  fake = createFakeDb({
    users: [{ _id, email: EMAIL, password: "h", emailVerified: false, isAdmin: true, inviteHash: "x" }],
    passwordResets: [{ userId: _id, token: "t" }, { userId: new ObjectId(), token: "other" }],
  });
  const { ok, user } = await run();
  expect(ok).toBe(true);
  expect(methods("deleteOne").filter((o) => o.collection !== "auth_rate_limits").map((o) => o.collection)).toEqual(["users"]);
  expect(methods("deleteMany")[0].filter).toEqual({ userId: _id });
  expect(fake.data.passwordResets).toHaveLength(1);
  expect(fake.data.users).toHaveLength(1);
  const created = fake.data.users[0];
  expect(created._id.toString()).not.toBe(_id.toString());
  expect(created).toMatchObject({ email: EMAIL, provider: "google", emailVerified: true });
  expect(created.password).toBeUndefined();
  expect(created.isAdmin).toBeUndefined();
  expect(user.id).toBe(created._id.toString());
});

it("gives no session when Google sends no address", async () => {
  fake = createFakeDb({ users: [] });
  const result = await (authOptions.callbacks.signIn as any)({ user: { name: "G" }, account: { provider: "google", providerAccountId: "p" } });
  expect(result).toBe(false);
  expect(fake.data.users).toEqual([]);
});
