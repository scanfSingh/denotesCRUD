/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
const mockMail = jest.fn();
jest.mock("@/lib/email", () =>
  Object.fromEntries(
    ["sendVerificationEmail", "sendAccountExistsEmail", "sendDeletionInProgressEmail", "sendPasswordResetEmail"].map((name) => [
      name,
      (...a: unknown[]) => mockMail(name, ...a),
    ])
  )
);
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: async () => "new-hash" } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
const mockAfter = jest.fn();
jest.mock("next/server", () => ({ after: (...a: unknown[]) => mockAfter(...a) }));
const mockLimit = jest.fn();
jest.mock("@/lib/security/authRateLimit", () => ({
  getAuthStore: async () => fake.db.collection("auth_rate_limits"),
  consumeAuthLimit: () => mockLimit(),
  hashKey: (v: string) => v,
}));
const mockContinue = jest.fn();
jest.mock("@/lib/security/passwordAttempts", () => ({ passwordAccepted: async () => {} }));
jest.mock("@/lib/account/deletion", () => ({ continueDeletion: (...a: unknown[]) => mockContinue(...a) }));
let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: async () => ({ db: () => fake.db }) } }));

import { ObjectId } from "mongodb";
import { snapshot } from "@/lib/account/__testutils__/twoUsers";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { sha256Hex } from "@/lib/security/addressKey";
import { registerUser, requestPasswordReset, resendVerificationEmail, resetPassword } from "../actions";

const EMAIL = "owner@example.com";
const ID = new ObjectId("a".repeat(24));
const RESET = "e".repeat(64);
const INVALID_RESET = { success: false, reason: "invalid", error: "This link is no longer valid" };

const form = (email = EMAIL) => {
  const fd = new FormData();
  fd.set("email", email);
  fd.set("password", "Password1");
  fd.set("name", "New");
  return fd;
};
const runScheduled = async () => {
  for (const [work] of mockAfter.mock.calls) await work();
};

beforeEach(() => {
  jest.resetAllMocks();
  mockLimit.mockResolvedValue({ allowed: true, count: 1 });
  mockMail.mockResolvedValue(true);
  fake = createFakeDb({
    auth_rate_limits: [],
    users: [{ _id: ID, email: EMAIL, name: "Owner", password: "h", emailVerified: true, deletingAt: new Date(0) }],
    passwordResets: [{ _id: new ObjectId(), userId: ID, tokenHash: sha256Hex(RESET), used: false, expiresAt: new Date("2099-01-01") }],
  }, { strictIds: true });
});

describe("while the account is being deleted", () => {
  it.each([["the same address", EMAIL], ["another letter case", "Owner@Example.com"]])(
    "sign-up gives the usual reply, sends only the notice, stores nothing and resumes: %s",
    async (_n, email) => {
      const before = snapshot(fake.data);
      expect(await registerUser(form(email))).toEqual({ success: true, emailSent: true });
      expect(mockMail.mock.calls).toEqual([["sendDeletionInProgressEmail", EMAIL]]);
      await runScheduled();
      expect(mockContinue.mock.calls).toEqual([[ID]]);
      // The id reserved for this address expires on its own; no account data changes.
      fake.data.auth_rate_limits = [];
      expect(snapshot(fake.data)).toEqual(before);
    }
  );

  it("sign-up is limited as usual", async () => {
    mockLimit.mockResolvedValue({ allowed: false, count: 11 });
    expect((await registerUser(form())).success).toBe(false);
    expect(mockMail).not.toHaveBeenCalled();
    expect(mockAfter).not.toHaveBeenCalled();
  });

  it.each([true, false])("resend and reset request store and send nothing (verified: %s)", async (emailVerified) => {
    fake.data.users[0].emailVerified = emailVerified;
    const before = snapshot(fake.data);
    expect(await resendVerificationEmail(EMAIL)).toMatchObject({ success: true });
    const reset = await requestPasswordReset(EMAIL);
    await runScheduled();
    expect(snapshot(fake.data)).toEqual(before);
    expect(mockMail).not.toHaveBeenCalled();
    fake.data.users = [];
    expect(await requestPasswordReset(EMAIL)).toEqual(reset);
  });

  it("an old reset link changes nothing, also when the account is gone", async () => {
    const before = snapshot(fake.data);
    expect(await resetPassword(RESET, "new-password")).toEqual(INVALID_RESET);
    expect(snapshot(fake.data)).toEqual(before);
    fake.data.users = [];
    expect(await resetPassword(RESET, "new-password")).toEqual(INVALID_RESET);
  });
});

it("a different active account with another letter case is not affected", async () => {
  fake.data.users.push({ _id: new ObjectId(), email: "Owner@Example.com", password: "h", emailVerified: true });
  await registerUser(form("Owner@Example.com"));
  expect(mockMail.mock.calls).toEqual([["sendAccountExistsEmail", "Owner@Example.com"]]);
  expect(mockAfter).not.toHaveBeenCalled();
});

it("after completion the address gets a new account that is not an admin", async () => {
  fake.data.users = [];
  expect(await registerUser(form())).toEqual({ success: true, emailSent: true });
  expect(fake.data.users).toEqual([expect.objectContaining({ email: EMAIL, emailVerified: false })]);
  expect(fake.data.users[0]).not.toHaveProperty("isAdmin");
  expect(String(fake.data.users[0]._id)).not.toBe(String(ID));
});

it("a reset link of an active account still works", async () => {
  delete fake.data.users[0].deletingAt;
  expect(await resetPassword(RESET, "new-password")).toMatchObject({ success: true });
  expect(fake.data.users[0].password).toBe("new-hash");
});
