/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const mockLog = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLog(...a),
  logger: { info: (...a: unknown[]) => mockLog(...a), warn: (...a: unknown[]) => mockLog(...a) },
}));
const mockHash = jest.fn();
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: (...a: unknown[]) => mockHash(...a) } }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { social: { invites: true } } }));
let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: async () => ({ db: () => fake.db }) } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { generateEmailToken, hashToken } from "@/lib/invites/token";
import { sha256Hex } from "@/lib/security/addressKey";
import { resetAuthRateLimitForTests } from "@/lib/security/authRateLimit";
import { allowPasswordAttempt } from "@/lib/security/passwordAttempts";
import { checkConfirmation, newConfirmationLink } from "../confirmation";
import { createResetLink, isResetLinkUsable, resetWithLink } from "../passwordReset";

const EMAIL = "ana@example.com";
const IP = "203.0.113.7";
const HOUR = 60 * 60_000;
const NOW = new Date("2026-12-20T10:00:00Z");
const ID = new ObjectId();
const INVITER = new ObjectId();
const INVITE = generateEmailToken();
const user = () => fake.data.users[0];
const resets = () => fake.data.passwordResets;
const reset = (token: unknown, password = "new password", ip: string | null = IP) => resetWithLink(fake.db, token, password, ip);
const accounts = () => JSON.stringify(fake.data.users);

/** One account and a new reset link for it. */
async function withLink(more: Record<string, unknown> = {}) {
  fake = createFakeDb({
    users: [
      { _id: ID, email: EMAIL, name: "Ana", password: "earlier", emailVerified: true, emailVerifiedAt: new Date(0), ...more },
      { _id: INVITER, email: "inviter@example.com", name: "Inviter", emailVerified: true },
    ],
    invites: [
      {
        _id: new ObjectId(), inviterId: INVITER, type: "link", status: "active", tokenHash: hashToken(INVITE),
        createdAt: NOW, expiresAt: new Date(NOW.getTime() + 24 * HOUR), uses: 0, cap: 25, redeemedBy: [],
      },
    ],
  }, { strictIds: true });
  return createResetLink(fake.db, ID);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW });
  resetAuthRateLimitForTests();
  process.env.INVITE_TOKEN_SECRET = "test-secret";
  mockHash.mockImplementation(async (password: string) => `hash of ${password}`);
});
afterEach(() => {
  jest.useRealTimers();
});

it("AC-3.4 stores only the hash of the link, for one hour", async () => {
  const token = await withLink();
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  expect(resets()).toEqual([
    { _id: expect.any(ObjectId), userId: ID, tokenHash: sha256Hex(token), expiresAt: new Date(NOW.getTime() + HOUR), createdAt: NOW, used: false },
  ]);
  expect(await isResetLinkUsable(fake.db, token)).toBe(true);
  jest.setSystemTime(NOW.getTime() + HOUR);
  expect(await isResetLinkUsable(fake.db, token)).toBe(false);
  expect(await reset(token)).toBe(false);
});

it("AC-3.4 does not accept the stored value, an unknown token or an unusable record", async () => {
  await withLink();
  resets().push({ _id: new ObjectId(), userId: ID, token: "b".repeat(64), used: false, expiresAt: new Date(NOW.getTime() + HOUR) });
  const before = accounts();
  for (const token of [resets()[0].tokenHash, "c".repeat(64), "b".repeat(64), "", undefined, { $ne: null }]) {
    expect(await isResetLinkUsable(fake.db, token)).toBe(false);
    expect(await reset(token)).toBe(false);
  }
  expect(accounts()).toBe(before);
  expect(mockHash).not.toHaveBeenCalled();
});

it("AC-3.7 checking a link changes nothing", async () => {
  const token = await withLink();
  fake.ops.length = 0;
  await isResetLinkUsable(fake.db, token);
  expect(fake.ops.map((op) => op.method)).toEqual(["findOne", "findOne"]);
});

it("AC-3.5 AC-3.6 saves the password exactly as typed and nothing else on a confirmed account", async () => {
  const token = await withLink();
  const before = { ...user() };
  expect(await reset(token, "  new password ")).toBe(true);
  expect(mockHash.mock.calls).toEqual([["  new password ", 10]]);
  expect(user()).toEqual({ ...before, password: "hash of   new password " });
  expect(resets()[0]).toMatchObject({ used: true, usedAt: NOW });
});

it("AC-3.4 works once, also when submitted twice at the same moment", async () => {
  const token = await withLink();
  const results = await Promise.all([reset(token, "first one"), reset(token, "second one")]);
  expect([...results].sort()).toEqual([false, true]);
  expect(user().password).toBe(results[0] ? "hash of first one" : "hash of second one");
  expect(await reset(token)).toBe(false);
});

it("AC-3.5 ends the account's other links and no one else's", async () => {
  const token = await withLink();
  const second = await createResetLink(fake.db, ID);
  const inviters = await createResetLink(fake.db, INVITER);
  expect(await reset(token)).toBe(true);
  expect(await isResetLinkUsable(fake.db, second)).toBe(false);
  expect(await isResetLinkUsable(fake.db, inviters)).toBe(true);
});

it("AC-3.3 adds a password to a Google account and keeps the provider", async () => {
  const token = await withLink({ password: undefined, provider: "google", providerId: "pid" });
  expect(await reset(token)).toBe(true);
  expect(user()).toMatchObject({ provider: "google", providerId: "pid", password: "hash of new password", emailVerified: true });
});

it("AC-3.6 confirms an account waiting for confirmation, ends its link and redeems its invite", async () => {
  const link = newConfirmationLink();
  const token = await withLink({
    emailVerified: false, emailVerifiedAt: undefined, verificationToken: "d".repeat(64), ...link.fields, pendingInviteHash: hashToken(INVITE),
  });
  expect(await reset(token)).toBe(true);
  expect(user()).toEqual({
    _id: ID, email: EMAIL, name: "Ana", password: "hash of new password", emailVerified: true, emailVerifiedAt: NOW, updatedAt: NOW,
  });
  expect(await checkConfirmation(fake.db, link.token)).toEqual({ status: "invalid" });
  expect(fake.data.friendRequests).toHaveLength(1);
  expect(String(fake.data.friendRequests[0].to)).toBe(String(ID));
});

it("AC-0.5 changes nothing on an account that is being deleted or gone", async () => {
  const token = await withLink();
  user().deletingAt = NOW;
  const before = accounts();
  expect(await isResetLinkUsable(fake.db, token)).toBe(false);
  expect(await reset(token)).toBe(false);
  expect(accounts()).toBe(before);
  fake.data.users = [];
  expect(await isResetLinkUsable(fake.db, token)).toBe(false);
  expect(await reset(token)).toBe(false);
  expect(fake.data.users).toEqual([]);
});

it("AC-0.5 changes nothing when the deletion starts during the reset", async () => {
  const token = await withLink();
  mockHash.mockImplementation(async () => {
    user().deletingAt = NOW;
    return "hash";
  });
  expect(await reset(token)).toBe(false);
  expect(user().password).toBe("earlier");
});

it("AC-1.7 clears the source counter and records the source, only with an IP", async () => {
  let token = await withLink();
  for (let i = 0; i < 10; i += 1) await allowPasswordAttempt({ kind: "signin", address: EMAIL }, IP);
  await reset(token);
  const keys = fake.data.auth_rate_limits.map((d) => d.key as string);
  expect(keys.filter((k) => k.startsWith("pw:signin:source:"))).toEqual([]);
  expect(keys.filter((k) => k.startsWith("pw:known:"))).toHaveLength(1);
  token = await withLink();
  await reset(token, "new password", null);
  expect(fake.data.auth_rate_limits ?? []).toEqual([]);
});

it("AC-4.7 puts no token in the logs", async () => {
  const token = await withLink({ emailVerified: false, pendingInviteHash: hashToken(INVITE) });
  fake.state.failOn = (op) => ["invites", "auth_rate_limits"].includes(op.collection);
  expect(await reset(token)).toBe(true);
  expect(mockLog).toHaveBeenCalled();
  expect(JSON.stringify(mockLog.mock.calls)).not.toContain(token);
});
