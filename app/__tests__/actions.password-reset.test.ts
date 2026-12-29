/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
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
const mockFindOne = jest.fn();
const mockInsertOne = jest.fn();
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: (...a: unknown[]) => mockConnect(...a) },
}));

import { requestPasswordReset } from "../actions";

const GENERIC = "If an account exists with this email, a password reset link has been sent.";
const HOUR = 3600000;

function expectNoWork() {
  expect(mockConnect).not.toHaveBeenCalled();
  expect(mockFindOne).not.toHaveBeenCalled();
  expect(mockHash).not.toHaveBeenCalled();
  expect(mockSendMail).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockConsume.mockReset().mockResolvedValue({ allowed: true, count: 1 });
  mockFindOne.mockReset().mockResolvedValue({ _id: "1", email: "ada+notes@example.com" });
  mockInsertOne.mockResolvedValue({ insertedId: "x" });
  mockSendMail.mockReset().mockResolvedValue(true);
  mockConnect.mockResolvedValue({ db: () => ({ collection: () => ({ findOne: mockFindOne, insertOne: mockInsertOne }) }) });
});

it("looks up the lower-cased address and mails the stored one", async () => {
  expect(await requestPasswordReset("  Ada+Notes@Example.COM ")).toEqual({
    success: true,
    message: "Password reset link has been sent to your email address.",
  });
  expect(mockFindOne).toHaveBeenCalledWith({ email: "ada+notes@example.com" });
  expect(mockSendMail.mock.calls[0][0]).toBe("ada+notes@example.com");
});

it("accepts an internationalised domain", async () => {
  await requestPasswordReset("user@उदाहरण.भारत");
  expect(mockFindOne).toHaveBeenCalledWith({ email: "user@उदाहरण.भारत" });
});

it("keeps the existing replies", async () => {
  mockFindOne.mockResolvedValueOnce(null);
  expect(await requestPasswordReset("ada@example.com")).toEqual({ success: false, message: GENERIC });
  expect(mockSendMail).not.toHaveBeenCalled();
  mockSendMail.mockResolvedValueOnce(false);
  expect(await requestPasswordReset("ada@example.com")).toEqual({ success: true, message: GENERIC });
  mockSendMail.mockRejectedValueOnce(new Error("smtp"));
  expect(await requestPasswordReset("ada@example.com")).toEqual({ success: true, message: GENERIC });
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
  expect(mockConsume.mock.invocationCallOrder[1]).toBeLessThan(mockConnect.mock.invocationCallOrder[0]);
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
