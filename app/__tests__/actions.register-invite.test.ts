/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: jest.fn().mockResolvedValue(true),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: async () => "hashed" } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
jest.mock("@/lib/security/authRateLimit", () => ({
  consumeAuthLimit: async () => ({ allowed: true, count: 1 }),
  hashKey: (v: string) => v,
}));

const flags = { social: { invites: true } };
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    social: {
      get invites() {
        return flags.social.invites;
      },
    },
  },
}));

let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => fake.db }) },
}));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { registerUser } from "../actions";
import { generateEmailToken, hashToken } from "@/lib/invites/token";

const NOW = new Date();
const token = generateEmailToken();

function form(extra: Record<string, string> = {}) {
  const fd = new FormData();
  fd.set("email", "new@example.com");
  fd.set("password", "Password1");
  fd.set("name", "New");
  for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  jest.clearAllMocks();
  flags.social.invites = true;
  process.env.INVITE_TOKEN_SECRET = "test-secret";
  fake = createFakeDb({
    invites: [
      {
        _id: new ObjectId(), inviterId: new ObjectId(), type: "link", status: "active", tokenHash: hashToken(token),
        createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), uses: 0, cap: 25, redeemedBy: [],
      },
    ],
  });
});

const user = () => fake.data.users[0];
const baseResponse = {
  success: true,
  needsVerification: true,
  message: "Please check your email to verify your account before logging in.",
};

it("stores only the token hash on a new user and leaves the response unchanged", async () => {
  expect(await registerUser(form({ invite: token }))).toEqual(baseResponse);
  expect(user().pendingInviteHash).toBe(hashToken(token));
  expect(JSON.stringify(fake.data.users)).not.toContain(token);
});

it("no invite field: no pendingInviteHash", async () => {
  expect(await registerUser(form())).toEqual(baseResponse);
  expect(user().pendingInviteHash).toBeUndefined();
});

it.each([["malformed", "nope"], ["unknown", generateEmailToken()], ["empty", ""]])(
  "%s token stores nothing and the response is unchanged",
  async (_n, bad) => {
    expect(await registerUser(form({ invite: bad }))).toEqual(baseResponse);
    expect(user().pendingInviteHash).toBeUndefined();
  }
);

it("revoked and expired invites store nothing", async () => {
  fake.data.invites[0].status = "revoked";
  await registerUser(form({ invite: token }));
  expect(user().pendingInviteHash).toBeUndefined();
  fake = createFakeDb({ invites: [{ ...fake.data.invites[0], status: "active", expiresAt: new Date(NOW.getTime() - 1000) }] });
  await registerUser(form({ invite: token }));
  expect(user().pendingInviteHash).toBeUndefined();
});

it("flag off stores nothing", async () => {
  flags.social.invites = false;
  await registerUser(form({ invite: token }));
  expect(user().pendingInviteHash).toBeUndefined();
});

it("the re-verification path (existing unverified user) also stores the hash", async () => {
  fake.data.users = [{ _id: new ObjectId(), email: "new@example.com", name: "New", emailVerified: false }];
  const res: any = await registerUser(form({ invite: token }));
  expect(res.success).toBe(true);
  expect(res.message).toContain("A new verification email has been sent");
  expect(user().pendingInviteHash).toBe(hashToken(token));
  expect(user().verificationToken).toBeDefined();
});

it("an already verified existing user is still refused and gets no hash", async () => {
  fake.data.users = [{ _id: new ObjectId(), email: "new@example.com", emailVerified: true }];
  expect(await registerUser(form({ invite: token }))).toEqual({ success: false, error: "User already exists" });
  expect(user().pendingInviteHash).toBeUndefined();
});
