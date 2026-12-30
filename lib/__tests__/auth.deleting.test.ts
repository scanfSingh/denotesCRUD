/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const mockAfter = jest.fn();
jest.mock("next/server", () => ({ after: (...a: unknown[]) => mockAfter(...a) }));
jest.mock("next/headers", () => ({ headers: async () => ({}) }));
jest.mock("next-auth", () => {
  class CredentialsSignin extends Error {
    code = "credentials";
  }
  return { __esModule: true, default: () => ({ auth: jest.fn() }), CredentialsSignin };
});
jest.mock("next-auth/providers/credentials", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("next-auth/providers/google", () => ({ __esModule: true, default: (o: unknown) => o }));
const mockCompare = jest.fn();
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: () => mockCompare() } }));
jest.mock("@/lib/security/passwordAttempts", () => ({ allowPasswordAttempt: async () => true, passwordAccepted: async () => {} }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));
jest.mock("@/lib/analytics/events", () => ({ trackEvent: jest.fn() }));
const mockContinue = jest.fn();
jest.mock("@/lib/account/deletion", () => ({ continueDeletion: (...a: unknown[]) => mockContinue(...a) }));
let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { AccountDeletingError, authOptions } from "../auth";

const { callbacks } = authOptions as any;
const authorize = (authOptions.providers[1] as any).authorize as (c: unknown) => Promise<any>;
const EMAIL = "owner@example.com";
const ID = new ObjectId("a".repeat(24));
const marked = (over = {}) => ({ _id: ID, email: EMAIL, password: "h", emailVerified: true, deletingAt: new Date(0), ...over });
const google = (email = EMAIL) => {
  const user: any = { id: "g", email, name: "G", image: "i" };
  return callbacks.signIn({ user, account: { provider: "google", providerAccountId: "p" } });
};
const writes = () => fake.ops.filter((o) => !o.method.startsWith("find"));
const runScheduled = async () => {
  for (const [work] of mockAfter.mock.calls) await work();
};

beforeEach(() => {
  jest.resetAllMocks();
  mockCompare.mockResolvedValue(true);
  mockConnect.mockImplementation(async () => ({ db: () => fake.db }));
  fake = createFakeDb({ users: [marked()] }, { strictIds: true });
});

describe("sign-in while the account is being deleted", () => {
  it("password: says so after a correct one, and resumes", async () => {
    const attempt = authorize({ email: EMAIL, password: "pw" });
    await expect(attempt).rejects.toBeInstanceOf(AccountDeletingError);
    await expect(attempt).rejects.toMatchObject({ code: "account_deleting" });
    await runScheduled();
    expect(mockContinue.mock.calls).toEqual([[ID]]);
    expect(writes()).toEqual([]);
  });

  it("password: a wrong one gets the usual answer and resumes nothing", async () => {
    mockCompare.mockResolvedValue(false);
    expect(await authorize({ email: EMAIL, password: "pw" })).toBeNull();
    expect(mockAfter).not.toHaveBeenCalled();
  });

  it("password: still answers when the work cannot be scheduled", async () => {
    mockAfter.mockImplementation(() => { throw new Error("x"); });
    await expect(authorize({ email: EMAIL, password: "pw" })).rejects.toBeInstanceOf(AccountDeletingError);
  });

  it.each([["the same address", EMAIL], ["another letter case", "Owner@Example.com"]])(
    "Google: goes back to the login page and writes nothing, %s",
    async (_n, email) => {
      expect(await google(email)).toBe("/login?error=account-deleting");
      await runScheduled();
      expect(mockContinue.mock.calls).toEqual([[ID]]);
      expect(writes()).toEqual([]);
    }
  );

  it("a different active account with another letter case still signs in", async () => {
    fake.data.users.push({ _id: new ObjectId(), email: "Owner@Example.com", password: "h", emailVerified: true });
    expect(await google("Owner@Example.com")).toBe(true);
    expect(await authorize({ email: "Owner@Example.com", password: "pw" })).toMatchObject({ email: "Owner@Example.com" });
    expect(mockContinue).not.toHaveBeenCalled();
  });

  it("after completion Google creates an empty account that is not an admin", async () => {
    fake.data.users = [];
    expect(await google()).toBe(true);
    expect(fake.data.users).toHaveLength(1);
    expect(fake.data.users[0]).toMatchObject({ email: EMAIL, emailVerified: true });
    expect(fake.data.users[0]).not.toHaveProperty("isAdmin");
    expect(String(fake.data.users[0]._id)).not.toBe(String(ID));
  });
});

describe("session check", () => {
  const jwt = (id: unknown) => callbacks.jwt({ token: { id, name: "n" } });

  it("ends the session of a marked, missing or malformed id, and keeps an active one", async () => {
    expect(await jwt(String(ID))).toBeNull();
    expect(await jwt("b".repeat(24))).toBeNull();
    expect(await jwt("x")).toBeNull();
    expect(await jwt(undefined)).toBeNull();
    delete fake.data.users[0].deletingAt;
    expect(await jwt(String(ID))).toEqual({ id: String(ID), name: "n" });
  });

  it("keeps the session when the database fails, and does not throw", async () => {
    mockConnect.mockRejectedValue(new Error("down"));
    expect(await jwt(String(ID))).toEqual({ id: String(ID), name: "n" });
  });

  it("does not read at sign-in", async () => {
    expect(await callbacks.jwt({ token: {}, user: { id: String(ID) }, account: { provider: "credentials" } })).toMatchObject({ id: String(ID) });
    expect(fake.ops).toEqual([]);
  });
});
