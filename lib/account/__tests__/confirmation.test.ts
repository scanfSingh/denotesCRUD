/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const mockLog = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLog(...a),
  logger: { info: (...a: unknown[]) => mockLog(...a), warn: (...a: unknown[]) => mockLog(...a) },
}));
const mockHash = jest.fn();
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: (...a: unknown[]) => mockHash(...a) } }));
const flags = { social: { invites: true } };
jest.mock("@/lib/featureFlags", () => ({ get featureFlags() { return flags; } }));
let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: async () => ({ db: () => fake.db }) } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { generateEmailToken, hashToken, hmacEmail } from "@/lib/invites/token";
import { sha256Hex } from "@/lib/security/addressKey";
import { resetAuthRateLimitForTests } from "@/lib/security/authRateLimit";
import { allowPasswordAttempt } from "@/lib/security/passwordAttempts";
import { checkConfirmation, confirmAccount, newConfirmationLink, replaceConfirmationLink } from "../confirmation";

const EMAIL = "Ana@example.com";
const PASSWORD = "Password1";
const IP = "203.0.113.7";
const DAY = 24 * 60 * 60_000;
const ID = new ObjectId();
const INVITER = new ObjectId();
const INVITE = generateEmailToken();
const INVALID = { status: "invalid" };
const user = () => fake.data.users.find((u) => String(u._id) === String(ID))!;
const confirm = (token: unknown, password: unknown = PASSWORD, ip: string | null = IP) => confirmAccount(fake.db, token, password, ip);
const usersSnapshot = () => JSON.stringify(fake.data.users);
const invite = (more: Record<string, unknown> = {}) => ({
  _id: new ObjectId(), inviterId: INVITER, type: "link", status: "active", tokenHash: hashToken(INVITE),
  createdAt: new Date(), expiresAt: new Date(Date.now() + DAY), uses: 0, cap: 25, redeemedBy: [], ...more,
});

/** An account waiting for confirmation, and its link. */
function waiting(more: Record<string, unknown> = {}) {
  const { token, fields } = newConfirmationLink();
  fake = createFakeDb({
    users: [
      { _id: INVITER, name: "Inviter", email: "inviter@example.com", emailVerified: true },
      { _id: ID, email: EMAIL, name: "Ana", emailVerified: false, ...fields, ...more },
    ],
    invites: [invite()],
  }, { strictIds: true });
  return token;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetAuthRateLimitForTests();
  flags.social.invites = true;
  process.env.INVITE_TOKEN_SECRET = "test-secret";
  mockHash.mockImplementation(async (password: string) => `hash of ${password}`);
});

describe("the link", () => {
  it("AC-2.10 is a random token of which only the hash is stored, for 24 hours", () => {
    const now = Date.now();
    const { token, fields } = newConfirmationLink();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(fields.verificationTokenHash).toBe(sha256Hex(token));
    expect(JSON.stringify(fields)).not.toContain(token);
    expect(fields.verificationTokenExpiry.getTime() - now).toBeGreaterThanOrEqual(DAY);
    expect(newConfirmationLink().token).not.toBe(token);
  });

  it("AC-2.10 the stored value is not accepted as a link", async () => {
    waiting();
    const stored = user().verificationTokenHash;
    expect(await checkConfirmation(fake.db, stored)).toEqual(INVALID);
    expect(await confirm(stored)).toEqual(INVALID);
  });

  it("AC-2.6 is replaced by a newer one, also when the account has the earlier field", async () => {
    const first = waiting({ verificationToken: "b".repeat(64) });
    const second = (await replaceConfirmationLink(fake.db, ID, { pendingInviteHash: "p" }))!;
    expect(await checkConfirmation(fake.db, first)).toEqual(INVALID);
    expect(await checkConfirmation(fake.db, "b".repeat(64))).toEqual(INVALID);
    expect(await checkConfirmation(fake.db, second)).toEqual({ status: "ready", email: EMAIL });
    expect(user()).toMatchObject({ name: "Ana", pendingInviteHash: "p" });
    expect(user()).not.toHaveProperty("verificationToken");
  });

  it.each([["confirmed", { emailVerified: true }], ["being deleted", { deletingAt: new Date(0) }]])(
    "AC-2.6 is not replaced on an account that is %s",
    async (_n, more) => {
      waiting(more);
      const before = usersSnapshot();
      expect(await replaceConfirmationLink(fake.db, ID)).toBeNull();
      expect(usersSnapshot()).toBe(before);
    }
  );
});

describe("checkConfirmation", () => {
  it("AC-2.4 changes nothing, however often it runs", async () => {
    const token = waiting();
    for (let i = 0; i < 3; i += 1) expect(await checkConfirmation(fake.db, token)).toEqual({ status: "ready", email: EMAIL });
    expect(fake.ops.every((op) => op.method.startsWith("find") && op.method !== "findOneAndUpdate")).toBe(true);
  });

  it.each([["missing", undefined], ["an object", { $ne: null }], ["too short", "ab"], ["in capitals", "A".repeat(64)]])(
    "AC-2.8 a token that is %s is invalid without a query",
    async (_n, token) => {
      waiting();
      expect(await checkConfirmation(fake.db, token)).toEqual(INVALID);
      expect(fake.ops).toEqual([]);
    }
  );

  it("AC-2.8 is invalid when unknown, expired, or already confirmed", async () => {
    waiting();
    expect(await checkConfirmation(fake.db, "c".repeat(64))).toEqual(INVALID);
    expect(await checkConfirmation(fake.db, waiting({ verificationTokenExpiry: new Date(Date.now() - 1) }))).toEqual(INVALID);
    expect(await checkConfirmation(fake.db, waiting({ emailVerified: true }))).toEqual(INVALID);
  });

  it("AC-2.8 is invalid when a confirmed account has exactly this address", async () => {
    const token = waiting();
    fake.data.users.push({ _id: new ObjectId(), email: EMAIL.toLowerCase(), emailVerified: true });
    expect(await checkConfirmation(fake.db, token)).toEqual({ status: "ready", email: EMAIL });
    fake.data.users.push({ _id: new ObjectId(), email: EMAIL, emailVerified: true });
    expect(await checkConfirmation(fake.db, token)).toEqual(INVALID);
    expect(await confirm(token)).toEqual(INVALID);
  });

  it("AC-2.7 accepts the earlier field until its expiry", async () => {
    const token = "d".repeat(64);
    const earlier = { verificationTokenHash: undefined, verificationToken: token };
    waiting(earlier);
    expect(await checkConfirmation(fake.db, token)).toEqual({ status: "ready", email: EMAIL });
    waiting({ ...earlier, verificationTokenExpiry: new Date(Date.now() - 1) });
    expect(await checkConfirmation(fake.db, token)).toEqual(INVALID);
  });
});

describe("confirmAccount", () => {
  it("AC-2.2 AC-2.3 confirms with the chosen password, replacing any stored one", async () => {
    const token = waiting({ password: "earlier-hash" });
    expect(await confirm(token, " Password 1 ")).toEqual({ status: "confirmed", email: EMAIL });
    expect(mockHash).toHaveBeenCalledWith(" Password 1 ", 10);
    expect(user()).toEqual({
      _id: ID, email: EMAIL, name: "Ana", password: "hash of  Password 1 ", emailVerified: true,
      emailVerifiedAt: expect.any(Date), updatedAt: expect.any(Date),
    });
  });

  it("AC-2.7 confirms with the earlier field", async () => {
    const token = "d".repeat(64);
    waiting({ verificationTokenHash: undefined, verificationToken: token });
    expect(await confirm(token)).toMatchObject({ status: "confirmed" });
    expect(user()).not.toHaveProperty("verificationToken");
  });

  it("AC-2.8 a password that breaks a rule keeps the link usable", async () => {
    const token = waiting();
    const before = usersSnapshot();
    expect(await confirm(token, "short")).toEqual({ status: "password", error: "Password must be at least 8 characters" });
    expect(await confirm(token, { a: 1 })).toEqual({ status: "password", error: "Password is required" });
    expect(usersSnapshot()).toBe(before);
    expect(await confirm(token)).toMatchObject({ status: "confirmed" });
  });

  it("AC-2.8 confirms once when submitted twice at the same moment", async () => {
    const token = waiting();
    const results = await Promise.all([confirm(token, "Password1"), confirm(token, "Password2")]);
    expect(results.map((r) => r.status).sort()).toEqual(["confirmed", "invalid"]);
    const winner = results[0].status === "confirmed" ? "Password1" : "Password2";
    expect(user().password).toBe(`hash of ${winner}`);
    expect(await confirm(token)).toEqual(INVALID);
  });

  it("AC-2.8 an unusable link costs no hash", async () => {
    waiting();
    expect(await confirm("c".repeat(64))).toEqual(INVALID);
    expect(mockHash).not.toHaveBeenCalled();
  });

  it("AC-0.5 changes nothing on an account that is being deleted", async () => {
    const token = waiting({ deletingAt: new Date(0) });
    const before = usersSnapshot();
    expect(await checkConfirmation(fake.db, token)).toEqual({ status: "deleting" });
    expect(await confirm(token)).toEqual({ status: "deleting" });
    expect(usersSnapshot()).toBe(before);
  });

  it("AC-1.7 clears the source counter and records the source, only with an IP", async () => {
    let token = waiting();
    for (let i = 0; i < 10; i += 1) await allowPasswordAttempt({ kind: "signin", address: EMAIL }, IP);
    await confirm(token);
    const keys = fake.data.auth_rate_limits.map((d) => d.key as string);
    expect(keys.filter((k) => k.startsWith("pw:signin:source:"))).toEqual([]);
    expect(keys.filter((k) => k.startsWith("pw:known:"))).toHaveLength(1);

    token = waiting();
    await confirm(token, PASSWORD, null);
    expect(fake.data.auth_rate_limits ?? []).toEqual([]);
  });

  it("AC-4.7 puts no token in the logs", async () => {
    const token = waiting({ pendingInviteHash: hashToken(INVITE) });
    fake.state.failOn = (op) => op.collection !== "users";
    expect(await confirm(token)).toMatchObject({ status: "confirmed" });
    expect(mockLog).toHaveBeenCalled();
    const text = JSON.stringify(mockLog.mock.calls);
    for (const value of [token, sha256Hex(token), INVITE]) expect(text).not.toContain(value);
  });
});

describe("invites", () => {
  it("AC-0.4 AC-2.5 redeems the invite given at sign-up, once and only on confirmation", async () => {
    const token = waiting({ pendingInviteHash: hashToken(INVITE) });
    await checkConfirmation(fake.db, token);
    await confirm("c".repeat(64));
    expect(fake.data.friendRequests ?? []).toEqual([]);
    await confirm(token);
    await confirm(token);
    expect(fake.data.friendRequests).toHaveLength(1);
    expect(fake.data.friendRequests[0]).toMatchObject({ status: "pending" });
    expect(String(fake.data.friendRequests[0].from)).toBe(String(INVITER));
    expect(String(fake.data.friendRequests[0].to)).toBe(String(ID));
    expect(user()).not.toHaveProperty("pendingInviteHash");
  });

  it("AC-0.4 redeems email invites for the confirmed address without a token", async () => {
    const token = waiting();
    fake.data.invites = [invite({ type: "email", status: "pending", inviteeEmailHash: hmacEmail(EMAIL) })];
    await confirm(token);
    expect(fake.data.friendRequests).toHaveLength(1);
    expect(fake.data.invites[0].status).toBe("accepted");
  });

  it("AC-0.4 does not redeem an email invite for a different address", async () => {
    const token = waiting({ pendingInviteHash: hashToken(INVITE) });
    fake.data.invites = [invite({ type: "email", status: "pending", inviteeEmailHash: hmacEmail("other@example.com") })];
    expect(await confirm(token)).toMatchObject({ status: "confirmed" });
    expect(fake.data.friendRequests ?? []).toEqual([]);
    expect(fake.data.invites[0].status).toBe("pending");
  });

  it("AC-0.4 confirms when redeeming fails", async () => {
    const token = waiting({ pendingInviteHash: hashToken(INVITE) });
    fake.state.failOn = (op) => op.collection === "invites";
    expect(await confirm(token)).toMatchObject({ status: "confirmed" });
    expect(user().emailVerified).toBe(true);
  });

  it("AC-0.4 confirms and leaves invites alone when the feature is off", async () => {
    flags.social.invites = false;
    const token = waiting({ pendingInviteHash: hashToken(INVITE) });
    expect(await confirm(token)).toMatchObject({ status: "confirmed" });
    expect(fake.data.friendRequests ?? []).toEqual([]);
  });
});
