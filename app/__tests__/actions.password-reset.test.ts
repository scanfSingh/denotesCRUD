/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const mockAfter = jest.fn();
jest.mock("next/server", () => ({ after: (...a: unknown[]) => mockAfter(...a) }));
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
const mockSendMail = jest.fn();
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: (...a: unknown[]) => mockSendMail(...a),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: jest.fn(),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
const mockHash = jest.fn();
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: (...a: unknown[]) => mockHash(...a) } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/headers", () => ({
  headers: async () => ({ get: (k: string) => (k === "x-forwarded-for" ? "1.2.3.4, 5.6.7.8" : null) }),
}));
const mockConsume = jest.fn();
jest.mock("@/lib/security/authRateLimit", () => ({
  consumeAuthLimit: (...a: unknown[]) => mockConsume(...a),
  hashKey: (v: string) => `h(${v.trim().toLowerCase()})`,
}));
jest.mock("@/lib/security/passwordAttempts", () => ({ passwordAccepted: async () => {} }));
let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: (...a: unknown[]) => mockConnect(...a) },
}));

import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { sha256Hex } from "@/lib/security/addressKey";
import { requestPasswordReset, resetPassword } from "../actions";

const ACCEPTED = {
  success: true,
  message:
    "Request received. If this address has an account, we'll email a reset link. If nothing arrives in a few minutes, check spam or try again later.",
};
const FAILED = "Something went wrong. Please try again.";
const EMAIL = "ada@example.com";
const TOKEN = "f".repeat(64);
const account = (more: Record<string, unknown> = {}) => ({ _id: "1", email: EMAIL, password: "h", emailVerified: true, ...more });
const seed = (...users: Record<string, unknown>[]) => {
  fake = createFakeDb({ users });
};
const links = () => fake.data.passwordResets ?? [];

/** Runs the work scheduled for after the reply. */
async function runScheduled() {
  const work = mockAfter.mock.calls.map(([callback]) => callback as () => Promise<void>);
  mockAfter.mockClear();
  for (const callback of work) await callback();
}

const HOUR = 3600000;

function expectNoWork() {
  expect(mockConnect).not.toHaveBeenCalled();
  expect(mockAfter).not.toHaveBeenCalled();
  expect(mockHash).not.toHaveBeenCalled();
  expect(mockSendMail).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockConsume.mockReset().mockResolvedValue({ allowed: true, count: 1 });
  mockAfter.mockReset();
  mockHash.mockReset().mockImplementation(async (password: string) => `hash of ${password}`);
  seed(account());
  mockSendMail.mockReset().mockResolvedValue(true);
  mockConnect.mockReset().mockImplementation(async () => ({ db: () => fake.db }));
});

it.each([
  ["unknown", []],
  ["with a password", [account()]],
  ["Google-only", [account({ password: undefined, provider: "google" })]],
  ["waiting for confirmation", [account({ password: undefined, emailVerified: false })]],
  ["being deleted", [account({ deletingAt: new Date(0) })]],
])("AC-3.1 AC-3.2 gives the one reply before any database work: %s", async (_n, users) => {
  seed(...users);
  expect(await requestPasswordReset(EMAIL)).toEqual(ACCEPTED);
  expect(mockAfter).toHaveBeenCalledTimes(1);
  expect(mockConnect).not.toHaveBeenCalled();
  expect(mockSendMail).not.toHaveBeenCalled();
  await runScheduled();
  expect(fake.ops.filter((op) => op.collection === "users")).toHaveLength(1);
});

it.each([
  ["returns false", () => mockSendMail.mockResolvedValue(false)],
  ["throws", () => mockSendMail.mockRejectedValue(new Error("smtp"))],
  ["is not reached", () => { fake.state.failOn = (op) => op.method === "insertOne"; }],
])("AC-3.1 gives the same reply and logs once when the send %s", async (_n, breakIt) => {
  breakIt();
  expect(await requestPasswordReset(EMAIL)).toEqual(ACCEPTED);
  await expect(runScheduled()).resolves.toBeUndefined();
  expect(mockLogError).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(mockLogError.mock.calls)).not.toContain(EMAIL);
});

it.each([
  ["a password", account()],
  ["Google only", account({ password: undefined, provider: "google" })],
  ["no confirmation yet", account({ password: undefined, emailVerified: false })],
  ["another letter case", account({ email: "Ada@Example.com" })],
])("AC-3.3 AC-3.4 AC-3.8 sends a link to the stored address: %s", async (_n, user) => {
  seed(user);
  await requestPasswordReset(` ${EMAIL} `);
  await runScheduled();
  expect(mockSendMail).toHaveBeenCalledTimes(1);
  const [to, url] = mockSendMail.mock.calls[0];
  expect(to).toBe(user.email);
  const token = new URL(url).searchParams.get("token")!;
  expect(new URL(url).pathname).toBe("/reset-password");
  expect(links()).toEqual([expect.objectContaining({ userId: "1", tokenHash: sha256Hex(token), used: false })]);
  expect(JSON.stringify(fake.data)).not.toContain(token);
});

it.each([
  ["unknown", []],
  ["being deleted", [account({ deletingAt: new Date(0) })]],
  ["a third spelling of two accounts", [account({ email: "Ada@example.com" }), account({ _id: "2", email: "ADA@example.com" })]],
])("AC-3.3 AC-3.9 stores and sends nothing: %s", async (_n, users) => {
  seed(...users);
  await requestPasswordReset(EMAIL);
  await runScheduled();
  expect(links()).toEqual([]);
  expect(mockSendMail).not.toHaveBeenCalled();
});

it("AC-3.8 finds an internationalised domain", async () => {
  seed(account({ email: "user@उदाहरण.भारत" }));
  await requestPasswordReset("user@उदाहरण.भारत");
  await runScheduled();
  expect(mockSendMail.mock.calls[0][0]).toBe("user@उदाहरण.भारत");
});

it.each([
  ["the limits cannot be checked", () => mockConsume.mockRejectedValue(new Error("x"))],
  ["the work cannot be scheduled", () => mockAfter.mockImplementation(() => { throw new Error("x"); })],
])("AC-3.2 asks to try again when %s", async (_n, breakIt) => {
  breakIt();
  expect(await requestPasswordReset(EMAIL)).toEqual({ success: false, error: FAILED });
  expect(mockConnect).not.toHaveBeenCalled();
});

describe("resetPassword", () => {
  const link = (more: Record<string, unknown> = {}) => {
    fake.data.passwordResets = [
      { _id: "r", userId: "1", tokenHash: sha256Hex(TOKEN), used: false, expiresAt: new Date("2099-01-01"), ...more },
    ];
  };

  it("AC-3.5 saves the password with its spaces", async () => {
    link();
    expect(await resetPassword(TOKEN, " new password ")).toEqual({ success: true, message: "Your password is saved" });
    expect(mockHash).toHaveBeenCalledWith(" new password ", 10);
    expect(fake.data.users[0].password).toBe("hash of  new password ");
  });

  it.each([["short", "12345"], ["blank", "        "], ["not text", { length: 9 }], ["missing", undefined]])(
    "AC-3.5 a password that is %s keeps the link usable",
    async (_n, password) => {
      link();
      expect(await resetPassword(TOKEN, password as string)).toEqual({
        success: false,
        reason: "password",
        error: "Password must be at least 6 characters long",
      });
      expect(mockConnect).not.toHaveBeenCalled();
      expect(await resetPassword(TOKEN, "new password")).toMatchObject({ success: true });
    }
  );

  it.each([["used", { used: true }], ["expired", { expiresAt: new Date(0) }]])("AC-3.4 a link that is %s", async (_n, more) => {
    link(more);
    expect(await resetPassword(TOKEN, "new password")).toEqual({
      success: false,
      reason: "invalid",
      error: "This link is no longer valid",
    });
    expect(fake.data.users).toEqual([account()]);
  });

  it("AC-4.7 reports a failure and logs no token", async () => {
    mockConnect.mockRejectedValue(new Error("down"));
    expect(await resetPassword(TOKEN, "new password")).toEqual({ success: false, reason: "failed", error: FAILED });
    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockLogError.mock.calls)).not.toContain(TOKEN);
  });
});

it.each([["empty", ""], ["blank", "  "], ["missing", undefined], ["object", { $ne: null }]])(
  "asks for an email: %s",
  async (_n, value) => {
    expect(await requestPasswordReset(value as string)).toEqual({ success: false, error: "Email is required" });
    expect(mockConsume).not.toHaveBeenCalled();
    expectNoWork();
  }
);

it.each([
  ["comma", "ada@example.com,bob@example.com"],
  ["semicolon", "ada@example.com; bob@example.com"],
  ["space", "ada@example.com bob@example.com"],
  ["over-long", `${"a".repeat(100000)}@example.com`],
])("asks for a valid address before any other work: %s", async (_n, value) => {
  expect(await requestPasswordReset(value)).toEqual({ success: false, error: "Please enter a valid email address" });
  expect(mockConsume).not.toHaveBeenCalled();
  expectNoWork();
});

it("checks the IP counter, then the address counter, before connecting", async () => {
  await requestPasswordReset(" Ada@Example.com ");
  expect(mockConsume.mock.calls).toEqual([
    ["reset:ip:h(1.2.3.4)", 10, HOUR],
    ["reset:email:h(ada@example.com)", 3, HOUR],
  ]);
  expect(mockConsume.mock.invocationCallOrder[1]).toBeLessThan(mockAfter.mock.invocationCallOrder[0]);
});

it.each([["IP", 1], ["address", 2]])("gives the limited reply when the %s counter refuses", async (_c, n) => {
  mockConsume.mockImplementation(async () => ({ allowed: mockConsume.mock.calls.length !== n, count: 11 }));
  expect(await requestPasswordReset("ada@example.com")).toEqual({
    success: false,
    error: "Too many requests. Please try again later.",
  });
  expect(mockConsume).toHaveBeenCalledTimes(n);
  expectNoWork();
});
