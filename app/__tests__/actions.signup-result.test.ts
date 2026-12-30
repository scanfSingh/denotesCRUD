/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const mockLog = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLog(...a),
  logWarn: (...a: unknown[]) => mockLog(...a),
  logger: { info: (...a: unknown[]) => mockLog(...a), warn: (...a: unknown[]) => mockLog(...a), error: (...a: unknown[]) => mockLog(...a) },
}));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
const mockSendVerification = jest.fn();
const mockSendAccountExists = jest.fn();
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: (...a: unknown[]) => mockSendVerification(...a),
  sendAccountExistsEmail: (...a: unknown[]) => mockSendAccountExists(...a),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
const mockTrack = jest.fn();
jest.mock("@/lib/analytics/events", () => ({ trackEvent: (...a: unknown[]) => mockTrack(...a) }));
const mockHash = jest.fn();
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: (...a: unknown[]) => mockHash(...a) } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
jest.mock("@/lib/security/authRateLimit", () => ({
  consumeAuthLimit: async () => ({ allowed: true, count: 1 }),
  hashKey: (v: string) => v,
}));

let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { registerUser } from "../actions";

const EMAIL = "ada@example.com";
const FORM_ERROR = { success: false, error: "Something went wrong and we couldn't sign you up. Please try again." };
const TOKEN = expect.stringMatching(/^[0-9a-f]{64}$/);

const unconfirmed = () => ({ _id: new ObjectId(), email: EMAIL, name: "Original", password: "original-hash", emailVerified: false });
const withPassword = () => ({ _id: new ObjectId(), email: EMAIL, name: "Original", password: "original-hash", emailVerified: true });
const googleOnly = () => ({ _id: new ObjectId(), email: EMAIL, name: "Original", provider: "google", providerId: "p", emailVerified: true });
const CASES: [string, () => Record<string, unknown> | null][] = [
  ["new", () => null],
  ["unconfirmed", unconfirmed],
  ["confirmed with a password", withPassword],
  ["confirmed with Google only", googleOnly],
];

function form() {
  const fd = new FormData();
  fd.set("email", EMAIL);
  fd.set("password", "Password1");
  fd.set("name", "Typed");
  return fd;
}
const seed = (user: Record<string, unknown> | null) => {
  fake = createFakeDb({ users: user ? [user] : [] });
};
const sends = () => mockSendVerification.mock.calls.length + mockSendAccountExists.mock.calls.length;
const writes = () => fake.ops.filter((o) => !o.method.startsWith("find"));

/** The first lookup finds nothing, then the insert reports that the address was stored in the meantime. */
function addedBetweenLookupAndInsert(user: Record<string, unknown> | null) {
  seed(null);
  const collection = fake.db.collection;
  fake.db.collection = (name: string) => {
    const col = collection(name);
    if (name !== "users") return col;
    return {
      ...col,
      insertOne: async () => {
        if (user) fake.data.users.push(user);
        throw Object.assign(new Error(`E11000 duplicate key { email: "${EMAIL}" }`), { code: 11000 });
      },
    };
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  mockHash.mockResolvedValue("new-hash");
  mockSendVerification.mockResolvedValue(true);
  mockSendAccountExists.mockResolvedValue(true);
  mockConnect.mockImplementation(async () => ({ db: () => fake.db }));
});

describe.each(CASES)("%s account", (_n, user) => {
  it("AC-3.4 replies the same after a good send", async () => {
    seed(user());
    expect(await registerUser(form())).toEqual({ success: true, emailSent: true });
  });

  it.each([
    ["returns false", async () => false],
    ["throws", async () => { throw new Error("mail down"); }],
  ])("AC-3.3 AC-3.4 replies the same when the mail helper %s", async (_h, send) => {
    seed(user());
    mockSendVerification.mockImplementation(send);
    mockSendAccountExists.mockImplementation(send);
    expect(await registerUser(form())).toEqual({ success: true, emailSent: false });
    expect(fake.data.users).toHaveLength(1);
  });

  it("AC-3.6 does one hash, the same two lookups and one send", async () => {
    seed(user());
    await registerUser(form());
    expect(mockHash).toHaveBeenCalledTimes(1);
    expect(mockHash).toHaveBeenCalledWith("Password1", 10);
    expect(fake.ops.filter((o) => o.collection === "users" && o.method === "findOne")).toHaveLength(2);
    expect(sends()).toBe(1);
  });

  it("AC-3.11 puts no address in the logs", async () => {
    seed(user());
    mockSendVerification.mockRejectedValue(new Error("mail down"));
    mockSendAccountExists.mockRejectedValue(new Error("mail down"));
    await registerUser(form());
    expect(mockLog).toHaveBeenCalledTimes(1);
    expect(String(mockLog.mock.calls[0])).not.toContain(EMAIL);
  });
});

it("AC-3.5 stores a new account and sends the verification email", async () => {
  seed(null);
  await registerUser(form());
  expect(fake.data.users[0]).toMatchObject({ email: EMAIL, name: "Typed", password: "new-hash", emailVerified: false });
  expect(mockSendVerification).toHaveBeenCalledWith(EMAIL, "Typed", fake.data.users[0].verificationToken);
  expect(mockTrack.mock.calls).toEqual([[fake.data.users[0]._id.toString(), "signup"]]);
});

it("AC-3.5 gives an unconfirmed account a new link and the verification email", async () => {
  const before = unconfirmed();
  seed(before);
  await registerUser(form());
  expect(fake.data.users).toEqual([{ ...before, verificationToken: TOKEN, verificationTokenExpiry: expect.any(Date) }]);
  expect(mockSendVerification).toHaveBeenCalledWith(EMAIL, "Original", fake.data.users[0].verificationToken);
  expect(mockTrack).not.toHaveBeenCalled();
});

it.each([["a password", withPassword], ["Google only", googleOnly]])(
  "AC-3.5 leaves a confirmed account with %s unchanged and sends the account email",
  async (_n, user) => {
    const before = user();
    seed(before);
    await registerUser(form());
    expect(fake.data.users).toEqual([before]);
    expect(writes()).toEqual([]);
    expect(mockSendAccountExists.mock.calls).toEqual([[EMAIL]]);
    expect(mockSendVerification).not.toHaveBeenCalled();
    expect(mockTrack).not.toHaveBeenCalled();
  }
);

describe("address stored between the lookup and the insert", () => {
  it.each([
    ["unconfirmed", unconfirmed, mockSendVerification],
    ["confirmed", withPassword, mockSendAccountExists],
  ])("AC-3.6 continues with the %s account: one hash and one send", async (_n, user, helper) => {
    const before = user();
    addedBetweenLookupAndInsert(before);
    expect(await registerUser(form())).toEqual({ success: true, emailSent: true });
    expect(mockHash).toHaveBeenCalledTimes(1);
    expect(sends()).toBe(1);
    expect(helper).toHaveBeenCalledTimes(1);
    expect(fake.data.users).toHaveLength(1);
    expect(fake.data.users[0].password).toBe("original-hash");
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("AC-3.7 shows the form error when there is still no account", async () => {
    addedBetweenLookupAndInsert(null);
    expect(await registerUser(form())).toEqual(FORM_ERROR);
    expect(sends()).toBe(0);
    expect(mockLog).toHaveBeenCalledTimes(1);
    expect(String(mockLog.mock.calls[0])).not.toContain(EMAIL);
  });
});

describe("server error before the send", () => {
  it.each([
    ["hash", null, () => mockHash.mockRejectedValue(new Error("x"))],
    ["connection", null, () => mockConnect.mockRejectedValue(new Error("x"))],
    ["lookup", null, () => { fake.state.failOn = (o) => o.method === "findOne"; }],
    ["insert", null, () => { fake.state.failOn = (o) => o.method === "insertOne"; }],
    ["new link", unconfirmed, () => { fake.state.failOn = (o) => o.method === "updateOne"; }],
  ])("AC-3.7 gives the form error and sends nothing: %s", async (_n, user, breakIt) => {
    seed(user ? user() : null);
    breakIt();
    expect(await registerUser(form())).toEqual(FORM_ERROR);
    expect(sends()).toBe(0);
  });
});
