/** @jest-environment node */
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
const mockFindOne = jest.fn();
const mockUpdateOne = jest.fn();
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: (...a: unknown[]) => {
      mockConnect(...a);
      return Promise.resolve({ db: () => ({ collection: () => ({ findOne: mockFindOne, updateOne: mockUpdateOne }) }) });
    },
  },
}));

import { resendVerificationEmail } from "../actions";

const GENERIC =
  "Request received. We send a new link only if this address is waiting to be confirmed. If nothing arrives in a few minutes, check spam or try again later.";
const ACCEPTED = { success: true, message: GENERIC };
const FAILED = { success: false, error: "Something went wrong. Please try again." };

/** Runs the work scheduled for after the reply. */
async function runScheduled() {
  const work = mockAfter.mock.calls.map(([callback]) => callback as () => Promise<void>);
  mockAfter.mockClear();
  for (const callback of work) await callback();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAfter.mockReset();
  mockFindOne.mockReset();
  mockUpdateOne.mockReset();
  mockConsume.mockReset().mockResolvedValue({ allowed: true, count: 1 });
  mockSendVerification.mockResolvedValue(true);
});

describe.each([
  ["unknown", null],
  ["confirmed", { _id: "1", emailVerified: true }],
  ["unconfirmed", { _id: "1", name: "N", emailVerified: false }],
])("%s address", (_n, user) => {
  it("AC-3.9 gets the accepted reply before the scheduled work runs", async () => {
    mockFindOne.mockResolvedValue(user);
    expect(await resendVerificationEmail("a@b.co")).toEqual(ACCEPTED);
    expect(mockAfter).toHaveBeenCalledTimes(1);
    expect(mockConnect).not.toHaveBeenCalled();
    expect(mockSendVerification).not.toHaveBeenCalled();
    await runScheduled();
    expect(mockFindOne).toHaveBeenCalledWith({ email: "a@b.co" });
  });
});

it.each([
  ["lookup", () => mockFindOne.mockRejectedValue(new Error("x"))],
  ["save", () => mockUpdateOne.mockRejectedValue(new Error("x"))],
  ["send", () => mockSendVerification.mockRejectedValue(new Error("x"))],
])("AC-3.9 gives the accepted reply and logs once when the %s fails", async (_n, breakIt) => {
  mockFindOne.mockResolvedValue({ _id: "1", name: "N" });
  breakIt();
  expect(await resendVerificationEmail("a@b.co")).toEqual(ACCEPTED);
  await expect(runScheduled()).resolves.toBeUndefined();
  expect(mockLogError).toHaveBeenCalledTimes(1);
  expect(String(mockLogError.mock.calls[0])).not.toContain("a@b.co");
});

it("AC-3.9 does not send when the new link was not saved", async () => {
  mockFindOne.mockResolvedValue({ _id: "1", name: "N" });
  mockUpdateOne.mockRejectedValue(new Error("x"));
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

it("rotates the token and sends only for unverified users", async () => {
  mockFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: "1", emailVerified: true });
  await resendVerificationEmail("a@b.co");
  await resendVerificationEmail("a@b.co");
  await runScheduled();
  expect(mockFindOne).toHaveBeenCalledTimes(2);
  expect(mockUpdateOne).not.toHaveBeenCalled();
  expect(mockSendVerification).not.toHaveBeenCalled();

  mockFindOne.mockResolvedValueOnce({ _id: "1", name: "N" });
  await resendVerificationEmail("a@b.co");
  await runScheduled();
  expect(mockUpdateOne).toHaveBeenCalledTimes(1);
  expect(mockSendVerification).toHaveBeenCalledWith("a@b.co", "N", expect.stringMatching(/^[0-9a-f]{64}$/));
});

it("checks the IP then the email limit with hashed keys", async () => {
  mockFindOne.mockResolvedValue(null);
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
  mockFindOne.mockResolvedValue({ _id: "1", name: "N" });
  await resendVerificationEmail("  Ada+Notes@Example.com ");
  await runScheduled();
  expect(mockFindOne).toHaveBeenCalledWith({ email: "Ada+Notes@Example.com" });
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
