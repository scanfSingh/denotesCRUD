/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: async (v: string) => `hash of ${v}` } }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { social: { invites: false } } }));
const mockTrack = jest.fn();
jest.mock("@/lib/analytics/events", () => ({ trackEvent: (...a: unknown[]) => mockTrack(...a) }));
const mockDeleteCard = jest.fn();
jest.mock("@/lib/reportCard/store", () => ({ deleteReportCardForUser: (...a: unknown[]) => mockDeleteCard(...a) }));
let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: async () => ({ db: () => fake.db }) } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { checkConfirmation, confirmAccount, newConfirmationLink } from "../confirmation";
import { createAccount } from "../createAccount";
import { resolveGoogleAccount } from "../googleAccount";

const EMAIL = "ana@example.com";
const OTHER_CASE = "Ana@Example.com";
const ID = new ObjectId();
const GOOGLE = { email: EMAIL, name: "Google Name", image: "picture", providerAccountId: "pid" };
const resolve = () => resolveGoogleAccount(fake.db, GOOGLE);
const seed = (...users: Record<string, unknown>[]) => {
  fake = createFakeDb({
    users: users.map((u) => ({ _id: new ObjectId(), email: EMAIL, name: "Ana", ...u })),
    passwordResets: [{ _id: new ObjectId(), userId: ID }, { _id: new ObjectId(), userId: new ObjectId() }],
  }, { strictIds: true });
};

/** Runs `change` once, just before the first write of this kind to `users`. */
function before(method: "updateOne" | "deleteOne", change: () => void) {
  const collection = fake.db.collection;
  let done = false;
  fake.db.collection = (name: string) => {
    const col = collection(name);
    if (name !== "users") return col;
    return {
      ...col,
      [method]: async (...a: unknown[]) => {
        if (!done) change();
        done = true;
        return (col as any)[method](...a);
      },
    };
  };
}

beforeEach(() => jest.clearAllMocks());

it("AC-0.3 creates a confirmed account when there is none", async () => {
  seed();
  const result = await resolve();
  expect(fake.data.users).toEqual([
    {
      _id: expect.any(ObjectId), email: EMAIL, name: "Google Name", image: "picture", provider: "google", providerId: "pid",
      emailVerified: true, emailVerifiedAt: expect.any(Date), createdAt: expect.any(Date),
    },
  ]);
  expect(result).toEqual({ status: "ok", userId: String(fake.data.users[0]._id) });
  expect(mockTrack.mock.calls).toEqual([[String(fake.data.users[0]._id), "signup"]]);
});

it.each([
  ["Google account", { provider: "google", providerId: "earlier", emailVerified: true }],
  ["confirmed password account", { password: "h", emailVerified: true, isAdmin: true }],
  ["confirmed account in another letter case", { email: OTHER_CASE, password: "h", emailVerified: true }],
])("AC-0.3 keeps id, name, address and password: %s", async (_n, more) => {
  seed({ _id: ID, ...more });
  const earlier = { ...fake.data.users[0] };
  expect(await resolve()).toEqual({ status: "ok", userId: String(ID) });
  expect(fake.data.users).toHaveLength(1);
  expect(fake.data.users[0]).toMatchObject({ providerId: "pid", ...earlier, provider: "google", emailVerified: true });
  expect(fake.data.passwordResets).toHaveLength(2);
  expect(mockTrack).not.toHaveBeenCalled();
});

it("AC-0.3 AC-2.9 confirms an account that has a provider: id, name and data stay, no password or open link", async () => {
  const waiting = { password: "h", verificationTokenHash: "t", verificationTokenExpiry: new Date(0), pendingInviteHash: "p" };
  seed({ _id: ID, provider: "google", providerId: "earlier", emailVerified: undefined, note: "kept", ...waiting });
  const { name } = fake.data.users[0];
  expect(await resolve()).toEqual({ status: "ok", userId: String(ID) });
  expect(fake.data.users).toHaveLength(1);
  expect(fake.data.users[0]).toMatchObject({ _id: ID, name, note: "kept", providerId: "earlier", emailVerified: true });
  for (const field of Object.keys(waiting)) expect(fake.data.users[0]).not.toHaveProperty(field);
  expect((fake.data.passwordResets ?? []).filter((r) => String(r.userId) === String(ID))).toEqual([]);
});

it("AC-0.5 reports an account that is being deleted and writes nothing", async () => {
  seed({ _id: ID, email: OTHER_CASE, deletingAt: new Date(0) });
  expect(await resolve()).toEqual({ status: "deleting", userId: ID });
  expect(fake.ops.map((op) => op.method)).toEqual(["find"]);
});

describe.each([["the same address", EMAIL], ["another letter case", OTHER_CASE]])("waiting for confirmation, %s", (_n, email) => {
  it("AC-2.9 without a password: same id, Google's name, and no link from before", async () => {
    const { token, fields } = newConfirmationLink();
    seed({ _id: ID, email, emailVerified: false, ...fields, verificationToken: "x", pendingInviteHash: "p" });
    expect(await resolve()).toEqual({ status: "ok", userId: String(ID) });
    expect(fake.data.users).toEqual([
      {
        _id: ID, email, name: "Google Name", image: "picture", provider: "google", providerId: "pid",
        emailVerified: true, emailVerifiedAt: expect.any(Date), updatedAt: expect.any(Date),
      },
    ]);
    expect(fake.data.passwordResets).toHaveLength(1);
    expect(await checkConfirmation(fake.db, token)).toEqual({ status: "invalid" });
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("AC-2.9 with a password: a new account", async () => {
    seed({ _id: ID, email, emailVerified: false, password: "h", isAdmin: true });
    const result = await resolve();
    expect(fake.data.users).toHaveLength(1);
    const [created] = fake.data.users;
    expect(created).toMatchObject({ email: EMAIL, name: "Google Name", emailVerified: true });
    expect(created).not.toHaveProperty("password");
    expect(created).not.toHaveProperty("isAdmin");
    expect(String(created._id)).not.toBe(String(ID));
    expect(result).toEqual({ status: "ok", userId: String(created._id) });
    expect(fake.data.passwordResets).toHaveLength(1);
    expect(mockDeleteCard).toHaveBeenCalledWith(ID);
    expect(mockTrack).toHaveBeenCalledTimes(1);
  });
});

it.each([["without a password", {}, "updateOne"], ["with a password", { password: "h" }, "deleteOne"]] as const)(
  "AC-2.9 keeps an account %s that is confirmed in the meantime",
  async (_n, more, method) => {
    seed({ _id: ID, emailVerified: false, ...more });
    before(method, () => Object.assign(fake.data.users[0], { emailVerified: true, password: "chosen" }));
    expect(await resolve()).toEqual({ status: "ok", userId: String(ID) });
    expect(fake.data.users).toHaveLength(1);
    expect(fake.data.users[0]).toMatchObject({ name: "Ana", password: "chosen", provider: "google", emailVerified: true });
  }
);

it("AC-2.9 confirming at the same moment leaves one confirmed account", async () => {
  const { token, fields } = newConfirmationLink();
  seed({ _id: ID, emailVerified: false, ...fields });
  const [google] = await Promise.all([resolve(), confirmAccount(fake.db, token, "Password1", null)]);
  expect(google).toEqual({ status: "ok", userId: String(ID) });
  expect(fake.data.users).toHaveLength(1);
  expect(fake.data.users[0]).toMatchObject({ _id: ID, provider: "google", emailVerified: true });
});

it("AC-5.2 two first sign-ins at the same moment use one account", async () => {
  seed();
  const results = await Promise.all([resolve(), resolve()]);
  expect(fake.data.users).toHaveLength(1);
  expect(results).toEqual(Array(2).fill({ status: "ok", userId: String(fake.data.users[0]._id) }));
  expect(mockTrack).toHaveBeenCalledTimes(1);
});

it.each([["sign-up first", true], ["Google first", false]])("AC-5.2 with a sign-up at the same moment: one confirmed account, %s", async (_n, signUpFirst) => {
  seed();
  const signUp = () =>
    createAccount(fake.db, OTHER_CASE, { emailVerified: false, ...newConfirmationLink().fields }, (m) => !m.user && !m.ambiguous);
  const [a, b] = await Promise.all(signUpFirst ? [signUp(), resolve()] : [resolve(), signUp()]);
  expect(fake.data.users).toHaveLength(1);
  expect(fake.data.users[0]).toMatchObject({ provider: "google", emailVerified: true });
  expect(signUpFirst ? b : a).toEqual({ status: "ok", userId: String(fake.data.users[0]._id) });
  expect(fake.data.auth_rate_limits).toEqual([]);
});

it("AC-3.9 several other spellings: creates an account with Google's exact address", async () => {
  seed({ email: "ANA@example.com", emailVerified: true }, { email: OTHER_CASE, emailVerified: true });
  await resolve();
  expect(fake.data.users).toHaveLength(3);
  expect(fake.data.users[2]).toMatchObject({ email: EMAIL, provider: "google" });
});

it("AC-0.3 stops after three rounds", async () => {
  seed({ _id: ID, emailVerified: false });
  const collection = fake.db.collection;
  const updateOne = jest.fn(async () => ({ matchedCount: 0 }));
  fake.db.collection = (name: string) => ({ ...collection(name), updateOne });
  await expect(resolve()).rejects.toThrow();
  expect(updateOne).toHaveBeenCalledTimes(3);
});
