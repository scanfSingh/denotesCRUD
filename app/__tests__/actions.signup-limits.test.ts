/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
const mockSendMail = jest.fn();
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: (...a: unknown[]) => mockSendMail(...a),
  sendAccountExistsEmail: (...a: unknown[]) => mockSendMail(...a),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("@/lib/analytics/events", () => ({ trackEvent: jest.fn() }));
const mockHash = jest.fn();
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: (...a: unknown[]) => mockHash(...a) } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
let mockForwarded: string | null;
jest.mock("next/headers", () => ({
  headers: async () => ({ get: (k: string) => (k === "x-forwarded-for" ? mockForwarded : null) }),
}));
const mockConsume = jest.fn();
jest.mock("@/lib/security/authRateLimit", () => ({
  getAuthStore: async () => fake.db.collection("auth_rate_limits"),
  consumeAuthLimit: (...a: unknown[]) => mockConsume(...a),
  hashKey: (v: string) => `h(${v.trim().toLowerCase()})`,
}));
let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: (...a: unknown[]) => mockConnect(...a) },
}));

import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { registerUser } from "../actions";

const LIMITED = { success: false, error: "Too many requests. Please try again later." };
const INVALID = { success: false, error: "Please enter a valid email address" };
const REQUIRED = { success: false, error: "Email is required" };
const HOUR = 3600000;

function form(fields: Record<string, string | Blob> = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ email: "ada@example.com", password: "Password1", name: "Ada", ...fields })) {
    fd.set(k, v);
  }
  return fd;
}

function expectNoWork() {
  expect(mockConnect).not.toHaveBeenCalled();
  expect(mockHash).not.toHaveBeenCalled();
  expect(mockSendMail).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockForwarded = "1.2.3.4, 5.6.7.8";
  mockConsume.mockReset().mockResolvedValue({ allowed: true, count: 1 });
  fake = createFakeDb({ users: [] });
  mockSendMail.mockResolvedValue(true);
  mockConnect.mockImplementation(async () => ({ db: () => fake.db }));
});

describe("signup address", () => {
  it.each([
    ["  Ada+Notes@Example.COM ", "Ada+Notes@Example.COM"],
    ["user@उदाहरण.भारत", "user@उदाहरण.भारत"],
  ])("looks up, stores and mails the parsed address for %j", async (entered, parsed) => {
    const res = await registerUser(form({ email: entered, name: "" }));
    expect(res).toEqual({ success: true, emailSent: true });
    expect(fake.data.users).toEqual([expect.objectContaining({ email: parsed, name: parsed })]);
    expect(mockSendMail).toHaveBeenCalledWith(parsed, parsed, expect.stringMatching(/^[0-9a-f]{64}$/));
  });

  it("mails the parsed address again for an unverified account", async () => {
    fake.data.users = [{ _id: "1", email: "ada@example.com", emailVerified: false }];
    const res = await registerUser(form({ email: " ada@example.com " }));
    expect(res.success).toBe(true);
    expect(mockSendMail).toHaveBeenCalledWith("ada@example.com", "ada@example.com", expect.any(String));
    expect(fake.data.users).toHaveLength(1);
  });

  it.each([
    ["comma", "ada@example.com,bob@example.com"],
    ["semicolon", "ada@example.com;bob@example.com"],
    ["space", "ada@example.com bob@example.com"],
    ["display name", "Ada <ada@example.com>"],
    ["blank", "   "],
    ["over-long", `${"a".repeat(100000)}@example.com`],
  ])("asks for a valid address before any other work: %s", async (_n, email) => {
    expect(await registerUser(form({ email }))).toEqual(INVALID);
    expect(mockConsume).not.toHaveBeenCalled();
    expectNoWork();
  });

  it.each([
    ["empty email", { email: "" }],
    ["email that is not text", { email: new Blob(["a"]) }],
  ])("asks for the address: %s", async (_n, fields) => {
    expect(await registerUser(form(fields as Record<string, string | Blob>))).toEqual(REQUIRED);
    expect(mockConsume).not.toHaveBeenCalled();
    expectNoWork();
  });

  it.each([
    ["empty", { password: "" }],
    ["not text", { password: new Blob(["a"]) }],
    ["short", { password: "x" }],
  ])("AC-2.1 ignores a password field that is %s", async (_n, fields) => {
    expect(await registerUser(form(fields as Record<string, string | Blob>))).toEqual({ success: true, emailSent: true });
    expect(mockHash).not.toHaveBeenCalled();
    expect(fake.data.users[0]).not.toHaveProperty("password");
  });

  it("treats a name that is not text as empty", async () => {
    await registerUser(form({ name: new Blob(["a"]) }));
    expect(fake.data.users[0].name).toBe("ada@example.com");
  });
});

describe("signup limits", () => {
  it("checks the IP counter, then the address counter, before connecting", async () => {
    await registerUser(form({ email: " Ada@Example.com " }));
    expect(mockConsume.mock.calls).toEqual([
      ["signup:ip:h(1.2.3.4)", 10, HOUR],
      ["signup:email:h(ada@example.com)", 3, HOUR],
    ]);
    expect(mockConsume.mock.invocationCallOrder[1]).toBeLessThan(mockConnect.mock.invocationCallOrder[0]);
  });

  it("uses one shared counter when there is no forwarded address", async () => {
    mockForwarded = null;
    await registerUser(form());
    expect(mockConsume.mock.calls[0][0]).toBe("signup:ip:h(unknown)");
  });

  describe.each([
    ["new", null],
    ["verified", { _id: "1", email: "ada@example.com", emailVerified: true }],
    ["unverified", { _id: "1", email: "ada@example.com", emailVerified: false }],
  ])("%s account", (_n, existing) => {
    it.each([["IP", 1], ["address", 2]])("gives the limited reply when the %s counter refuses", async (_c, n) => {
      fake.data.users = existing ? [existing] : [];
      mockConsume.mockImplementation(async () => ({ allowed: mockConsume.mock.calls.length !== n, count: 11 }));
      expect(await registerUser(form())).toEqual(LIMITED);
      expect(mockConsume).toHaveBeenCalledTimes(n);
      expect(fake.ops).toEqual([]);
      expectNoWork();
    });
  });
});
