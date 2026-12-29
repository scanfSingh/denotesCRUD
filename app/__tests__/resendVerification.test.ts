/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
const mockSendVerification = jest.fn();
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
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

const GENERIC = "If an account exists and is unverified, a verification email has been sent.";

beforeEach(() => {
  jest.clearAllMocks();
  mockConsume.mockResolvedValue({ allowed: true, count: 1 });
  mockSendVerification.mockResolvedValue(true);
});

it("returns the same generic result for unknown, verified and unverified accounts", async () => {
  mockFindOne.mockResolvedValueOnce(null);
  const unknown = await resendVerificationEmail("a@b.co");
  mockFindOne.mockResolvedValueOnce({ _id: "1", emailVerified: true });
  const verified = await resendVerificationEmail("a@b.co");
  mockFindOne.mockResolvedValueOnce({ _id: "1", name: "N", emailVerified: false });
  const unverified = await resendVerificationEmail("a@b.co");
  for (const r of [unknown, verified, unverified]) expect(r).toEqual({ success: true, message: GENERIC });
});

it("rotates the token and sends only for unverified users", async () => {
  mockFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: "1", emailVerified: true });
  await resendVerificationEmail("a@b.co");
  await resendVerificationEmail("a@b.co");
  expect(mockUpdateOne).not.toHaveBeenCalled();
  expect(mockSendVerification).not.toHaveBeenCalled();

  mockFindOne.mockResolvedValueOnce({ _id: "1", name: "N" });
  await resendVerificationEmail("a@b.co");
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
  expect(mockFindOne).toHaveBeenCalledWith({ email: "Ada+Notes@Example.com" });
  expect(mockSendVerification).toHaveBeenCalledWith("Ada+Notes@Example.com", "N", expect.any(String));

  jest.clearAllMocks();
  for (const value of ["a@b.co,c@d.co", "a@b.co;c@d.co", "<a@b.co>", `${"a".repeat(1000)}@b.co`]) {
    expect(await resendVerificationEmail(value)).toEqual({ success: false, error: "Please enter a valid email address" });
  }
  expect(mockConsume).not.toHaveBeenCalled();
  expect(mockConnect).not.toHaveBeenCalled();
  expect(mockSendVerification).not.toHaveBeenCalled();
});
