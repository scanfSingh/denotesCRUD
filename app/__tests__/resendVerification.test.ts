/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const mockAfter = jest.fn();
jest.mock("next/server", () => ({ after: (...a: unknown[]) => mockAfter(...a) }));
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
const mockSendVerification = jest.fn();
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendAccountExistsEmail: jest.fn(),
  sendVerificationEmail: (...a: unknown[]) => mockSendVerification(...a),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: async () => "h" } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => (k === "x-forwarded-for" ? "1.2.3.4, 5.6.7.8" : null) }) }));
const mockConsume = jest.fn();
jest.mock("@/lib/security/authRateLimit", () => ({
  consumeAuthLimit: (...a: unknown[]) => mockConsume(...a),
  hashKey: (v: string) => `h(${v.toLowerCase()})`,
}));
let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: (...a: unknown[]) => {
      mockConnect(...a);
      return Promise.resolve({ db: () => fake.db });
    },
  },
}));

import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { sha256Hex } from "@/lib/security/addressKey";
import { resendVerificationEmail } from "../actions";

const GENERIC =
  "Request received. We send a new link only if this address is waiting to be confirmed. If nothing arrives in a few minutes, check spam or try again later.";
const ACCEPTED = { success: true, message: GENERIC };
const FAILED = { success: false, error: "Something went wrong. Please try again." };

const WAITING = { _id: "1", email: "a@b.co", name: "N", emailVerified: false };
const seed = (...users: Record<string, unknown>[]) => {
  fake = createFakeDb({ users });
};
const writes = () => fake.ops.filter((op) => !op.method.startsWith("find"));

/** Runs the work scheduled for after the reply. */
async function runScheduled() {
  const work = mockAfter.mock.calls.map(([callback]) => callback as () => Promise<void>);
  mockAfter.mockClear();
  for (const callback of work) await callback();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAfter.mockReset();
  seed();
  mockConsume.mockReset().mockResolvedValue({ allowed: true, count: 1 });
  mockSendVerification.mockResolvedValue(true);
});

describe.each([
  ["unknown", null],
  ["confirmed", { ...WAITING, emailVerified: true }],
  ["unconfirmed", WAITING],
])("%s address", (_n, user) => {
  it("AC-3.9 gets the accepted reply before the scheduled work runs", async () => {
    seed(...(user ? [user] : []));
    expect(await resendVerificationEmail("a@b.co")).toEqual(ACCEPTED);
    expect(mockAfter).toHaveBeenCalledTimes(1);
    expect(mockConnect).not.toHaveBeenCalled();
    expect(mockSendVerification).not.toHaveBeenCalled();
    await runScheduled();
    expect(fake.ops.filter((op) => op.method.startsWith("find"))).toHaveLength(1);
  });
});

it.each([
  ["lookup", () => { fake.state.failOn = (op) => op.method === "find"; }],
  ["save", () => { fake.state.failOn = (op) => op.method === "updateOne"; }],
  ["send", () => mockSendVerification.mockRejectedValue(new Error("x"))],
])("AC-3.9 gives the accepted reply and logs once when the %s fails", async (_n, breakIt) => {
  seed(WAITING);
  breakIt();
  expect(await resendVerificationEmail("a@b.co")).toEqual(ACCEPTED);
  await expect(runScheduled()).resolves.toBeUndefined();
  expect(mockLogError).toHaveBeenCalledTimes(1);
  expect(String(mockLogError.mock.calls[0])).not.toContain("a@b.co");
});

it("AC-3.9 does not send when the new link was not saved", async () => {
  seed(WAITING);
  fake.state.failOn = (op) => op.method === "updateOne";
  await resendVerificationEmail("a@b.co");
  await runScheduled();
  expect(mockSendVerification).not.toHaveBeenCalled();
});

it.each([
  ["the limits cannot be checked", () => mockConsume.mockRejectedValue(new Error("x"))],
  ["the work cannot be scheduled", () => mockAfter.mockImplementation(() => { throw new Error("x"); })],
])("AC-3.9 asks to try again when %s, without any lookup", async (_n, breakIt) => {
  breakIt();
  expect(await resendVerificationEmail("a@b.co")).toEqual(FAILED);
  expect(mockConnect).not.toHaveBeenCalled();
});

it.each([
  ["unknown", []],
  ["confirmed", [{ ...WAITING, emailVerified: true }]],
  ["being deleted", [{ ...WAITING, deletingAt: new Date(0) }]],
  ["one of two spellings that match neither", [{ ...WAITING, email: "A@b.co" }, { ...WAITING, _id: "2", email: "a@B.co" }]],
])("writes and sends nothing for an address that is %s", async (_n, users) => {
  seed(...users);
  await resendVerificationEmail("a@b.co");
  await runScheduled();
  expect(writes()).toEqual([]);
  expect(mockSendVerification).not.toHaveBeenCalled();
});

it("AC-2.6 AC-2.10 replaces the link, stores its hash and sends it to the stored address", async () => {
  seed({ ...WAITING, email: "A@b.co", verificationToken: "earlier", verificationTokenHash: "earlier" });
  await resendVerificationEmail("a@b.co");
  await runScheduled();
  expect(mockSendVerification.mock.calls).toEqual([["A@b.co", "N", expect.stringMatching(/^[0-9a-f]{64}$/)]]);
  expect(fake.data.users).toEqual([
    {
      ...WAITING,
      email: "A@b.co",
      verificationTokenHash: sha256Hex(mockSendVerification.mock.calls[0][2]),
      verificationTokenExpiry: expect.any(Date),
    },
  ]);
});

it("checks the IP then the email limit with hashed keys", async () => {
  await resendVerificationEmail("A@b.co");
  expect(mockConsume.mock.calls[0]).toEqual(["resend:ip:h(1.2.3.4)", 10, 3600000]);
  expect(mockConsume.mock.calls[1]).toEqual(["resend:email:h(a@b.co)", 3, 3600000]);
});

it.each([[1], [2]])("is rate limited when limiter call %i denies", async (n) => {
  mockConsume.mockImplementation(async () => ({ allowed: mockConsume.mock.calls.length !== n, count: 9 }));
  const res = await resendVerificationEmail("a@b.co");
  expect(res).toEqual({ success: false, error: "Too many requests. Please try again later." });
  expect(mockAfter).not.toHaveBeenCalled();
  expect(mockConnect).not.toHaveBeenCalled();
  expect(mockSendVerification).not.toHaveBeenCalled();
});

it("rejects invalid email before any limiter or db work", async () => {
  expect((await resendVerificationEmail("nope")).success).toBe(false);
  expect(mockConsume).not.toHaveBeenCalled();
});

it("uses the shared address parser", async () => {
  seed({ ...WAITING, email: "Ada+Notes@Example.com" });
  await resendVerificationEmail("  Ada+Notes@Example.com ");
  await runScheduled();
  expect(mockSendVerification).toHaveBeenCalledWith("Ada+Notes@Example.com", "N", expect.any(String));

  jest.clearAllMocks();
  for (const value of ["a@b.co,c@d.co", "a@b.co;c@d.co", "<a@b.co>", `${"a".repeat(1000)}@b.co`]) {
    expect(await resendVerificationEmail(value)).toEqual({ success: false, error: "Please enter a valid email address" });
  }
  expect(mockAfter).not.toHaveBeenCalled();
  expect(mockConsume).not.toHaveBeenCalled();
  expect(mockConnect).not.toHaveBeenCalled();
  expect(mockSendVerification).not.toHaveBeenCalled();
});
