/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const mockAfter = jest.fn();
jest.mock("next/server", () => ({ after: (...a: unknown[]) => mockAfter(...a) }));
jest.mock("next-auth", () => ({ __esModule: true, default: () => ({ auth: jest.fn() }), CredentialsSignin: class extends Error {} }));
jest.mock("next-auth/providers/credentials", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("next-auth/providers/google", () => ({ __esModule: true, default: (o: unknown) => o }));
const mockCompare = jest.fn();
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: (...a: unknown[]) => mockCompare(...a) } }));
const mockLogError = jest.fn();
jest.mock("@/lib/security/passwordAttempts", () => ({ allowPasswordAttempt: async () => true, passwordAccepted: async () => {} }));
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a), logWarn: jest.fn(), logger: { info: jest.fn() } }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { social: { invites: false } } }));

let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { authOptions } from "../auth";

const EMAIL = "owner@x.com";
const NOW = new Date("2026-12-20T10:00:00Z");
const { callbacks } = authOptions as any;
const events = () => (authOptions as any).events;
const authorize = (authOptions.providers[1] as any).authorize as (c: unknown) => Promise<any>;

/** The order NextAuth uses: provider result, `signIn` callback, `jwt` callback, then the event with the same user. */
async function signIn(method: "password" | "google") {
  let user: any = { id: "provider-id", email: EMAIL, name: "G", image: "i" };
  let account: any = { provider: "google", providerAccountId: "pid" };
  if (method === "password") {
    user = await authorize({ email: EMAIL, password: "pw" }).catch(() => null);
    account = { provider: "credentials" };
    if (!user) return { signedIn: false };
  }
  if (!(await callbacks.signIn({ user, account }))) return { signedIn: false };
  await callbacks.jwt({ token: {}, user, account });
  expect(mockAfter).not.toHaveBeenCalled();
  return { signedIn: true, result: events().signIn({ user, account }) };
}
async function runScheduled() {
  for (const [callback] of mockAfter.mock.calls) await callback();
}
const verified = () => ({ _id: new ObjectId(), email: EMAIL, password: "h", emailVerified: true });
const googleUser = () => ({ _id: new ObjectId(), email: EMAIL, provider: "google", emailVerified: true });
const other = () => ({ _id: new ObjectId(), email: "other@x.com" });

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers({ now: NOW });
  mockCompare.mockResolvedValue(true);
  mockConnect.mockImplementation(async () => ({ db: () => fake.db }));
});
afterEach(() => {
  jest.useRealTimers();
});

it.each([
  ["password", "password", verified],
  ["existing Google", "google", googleUser],
] as const)("AC-4.6 saves the sign-in time on the right user: %s", async (_n, method, make) => {
  const user = make();
  fake = createFakeDb({ users: [other(), user] });
  expect((await signIn(method)).signedIn).toBe(true);
  expect(mockAfter).toHaveBeenCalledTimes(1);
  jest.setSystemTime(new Date(NOW.getTime() + 5000));
  await runScheduled();
  expect(fake.data.users[1]._id).toEqual(user._id);
  expect(fake.data.users[1].lastLoginAt).toEqual(NOW);
  expect(fake.data.users[0].lastLoginAt).toBeUndefined();
});

it.each([
  ["first Google sign-in", () => []],
  ["replaced account", () => [{ ...verified(), emailVerified: false }]],
])("AC-4.6 saves the time on the new document: %s", async (_n, users) => {
  const before = users();
  fake = createFakeDb({ users: before });
  await signIn("google");
  await runScheduled();
  expect(fake.data.users).toHaveLength(1);
  expect(fake.data.users[0]).toMatchObject({ provider: "google", lastLoginAt: NOW });
  expect(before.map((u) => u._id)).not.toContainEqual(fake.data.users[0]._id);
});

it.each([
  ["wrong password", "password", () => mockCompare.mockResolvedValue(false)],
  ["unconfirmed account", "password", () => { fake.data.users[0].emailVerified = false; }],
  ["refused Google sign-in", "google", () => mockConnect.mockRejectedValue(new Error("x"))],
] as const)("AC-4.6 schedules nothing: %s", async (_n, method, change) => {
  fake = createFakeDb({ users: [verified()] });
  change();
  expect((await signIn(method)).signedIn).toBe(false);
  expect(mockAfter).not.toHaveBeenCalled();
});

it("AC-4.6 schedules nothing when a page reads an existing session", async () => {
  fake = createFakeDb({ users: [verified()] });
  const token = await callbacks.jwt({ token: { id: fake.data.users[0]._id.toString() } });
  await callbacks.session({ session: { user: {} }, token });
  expect(mockAfter).not.toHaveBeenCalled();
  expect(fake.ops.map((op) => op.method)).toEqual(["findOne"]);
});

it("AC-4.6 never creates a user", async () => {
  fake = createFakeDb({ users: [] });
  const updateOne = jest.fn();
  mockConnect.mockResolvedValue({ db: () => ({ collection: () => ({ updateOne }) }) });
  const id = new ObjectId().toString();
  events().signIn({ user: { id } });
  await runScheduled();
  expect(updateOne.mock.calls).toEqual([[{ _id: new ObjectId(id) }, { $set: { lastLoginAt: NOW } }]]);
});

describe.each([["password", verified], ["google", googleUser]] as const)("%s sign-in", (method, make) => {
  beforeEach(() => {
    fake = createFakeDb({ users: [make()] });
  });

  it("AC-4.7 completes when the work cannot be scheduled", async () => {
    mockAfter.mockImplementation(() => { throw new Error("x"); });
    expect(await signIn(method)).toEqual({ signedIn: true, result: undefined });
    expect(mockLogError).toHaveBeenCalledTimes(1);
  });

  it("AC-4.7 completes when the save fails", async () => {
    expect(await signIn(method)).toEqual({ signedIn: true, result: undefined });
    mockConnect.mockRejectedValue(new Error("x"));
    await expect(runScheduled()).resolves.toBeUndefined();
    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockLogError.mock.calls)).not.toContain(EMAIL);
  });

  it("AC-4.7 completes when the save never settles", async () => {
    mockAfter.mockImplementation((callback: () => Promise<void>) => void callback());
    const collection = fake.db.collection;
    const updateOne = jest.fn((_filter: unknown, update: { $set: object }) =>
      "lastLoginAt" in update.$set ? new Promise(() => {}) : Promise.resolve()
    );
    fake.db.collection = (name: string) => ({ ...collection(name), updateOne });
    expect(await signIn(method)).toEqual({ signedIn: true, result: undefined });
    expect(mockLogError).not.toHaveBeenCalled();
  });
});

it("AC-4.7 handles a user without a valid id", async () => {
  fake = createFakeDb({ users: [] });
  expect(events().signIn({ user: { id: "not-an-id" } })).toBeUndefined();
  await expect(runScheduled()).resolves.toBeUndefined();
  expect(mockLogError).toHaveBeenCalledTimes(1);
});
