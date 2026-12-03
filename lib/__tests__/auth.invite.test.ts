/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("next-auth", () => ({ __esModule: true, default: () => ({ auth: jest.fn() }), CredentialsSignin: class extends Error {} }));
jest.mock("next-auth/providers/credentials", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("next-auth/providers/google", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: jest.fn() } }));

const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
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

const store = { get: jest.fn(), delete: jest.fn(), set: jest.fn() };
let cookiesImpl: () => Promise<typeof store>;
jest.mock("next/headers", () => ({ cookies: () => cookiesImpl() }));

let fake: ReturnType<typeof createFakeDb>;
let dbDown = false;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => {
      if (dbDown) throw new Error("down");
      return { db: () => fake.db };
    },
  },
}));

let redeemMode: "real" | "throw" = "real";
jest.mock("@/lib/invites/redeem", () => {
  const actual = jest.requireActual("@/lib/invites/redeem");
  return {
    ...actual,
    redeemInvite: (...a: unknown[]) => (redeemMode === "throw" ? Promise.reject(new Error("boom")) : actual.redeemInvite(...a)),
    redeemEmailInvitesForUser: (...a: unknown[]) =>
      redeemMode === "throw" ? Promise.reject(new Error("boom")) : actual.redeemEmailInvitesForUser(...a),
  };
});

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { authOptions } from "../auth";
import { generateEmailToken, hashToken, hmacEmail } from "@/lib/invites/token";

const INVITER = new ObjectId();
const NOW = new Date();
const EMAIL = "guser@example.com";
const token = generateEmailToken();
const signIn = (user: any = { email: EMAIL, name: "G", image: "i" }) =>
  (authOptions.callbacks.signIn as any)({ user, account: { provider: "google", providerAccountId: "pid" } });

function linkInvite() {
  return {
    _id: new ObjectId(), inviterId: INVITER, type: "link", status: "active", tokenHash: hashToken(token),
    createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), uses: 0, cap: 25, redeemedBy: [],
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  flags.social.invites = true;
  dbDown = false;
  redeemMode = "real";
  process.env.INVITE_TOKEN_SECRET = "test-secret";
  store.get.mockReturnValue({ value: token });
  cookiesImpl = async () => store;
  fake = createFakeDb({
    users: [{ _id: INVITER, name: "Inviter", email: "inviter@example.com" }],
    invites: [linkInvite()],
  });
});

it("new Google user: creates the user, redeems the cookie token, clears the cookie, returns true", async () => {
  expect(await signIn()).toBe(true);
  const created = fake.data.users.find((u) => u.email === EMAIL)!;
  expect(created.emailVerified).toBe(true);
  expect(fake.data.friendRequests).toHaveLength(1);
  expect(String(fake.data.friendRequests[0].from)).toBe(String(INVITER));
  expect(String(fake.data.friendRequests[0].to)).toBe(String(created._id));
  expect(store.delete).toHaveBeenCalledWith("denotes_invite");
});

it("existing Google user also redeems", async () => {
  const existing = { _id: new ObjectId(), email: EMAIL, name: "G", provider: "google", emailVerified: true };
  fake.data.users.push(existing);
  expect(await signIn()).toBe(true);
  expect(String(fake.data.friendRequests[0].to)).toBe(String(existing._id));
  expect(fake.data.invites[0].uses).toBe(1);
});

it("email-match sweep works with no cookie", async () => {
  store.get.mockReturnValue(undefined);
  fake.data.invites = [
    {
      _id: new ObjectId(), inviterId: INVITER, type: "email", status: "pending", tokenHash: hashToken(generateEmailToken()),
      createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), inviteeEmailHash: hmacEmail(EMAIL),
    },
  ];
  expect(await signIn()).toBe(true);
  expect(fake.data.friendRequests).toHaveLength(1);
  expect(store.delete).not.toHaveBeenCalled();
});

it("a thrown redeem error still returns true", async () => {
  redeemMode = "throw";
  expect(await signIn()).toBe(true);
  expect(fake.data.users.find((u) => u.email === EMAIL)).toBeDefined();
});

it("unreadable cookies still return true (sweep fallback runs)", async () => {
  cookiesImpl = async () => {
    throw new Error("outside request scope");
  };
  fake.data.invites = [
    {
      _id: new ObjectId(), inviterId: INVITER, type: "email", status: "pending", tokenHash: hashToken(generateEmailToken()),
      createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), inviteeEmailHash: hmacEmail(EMAIL),
    },
  ];
  expect(await signIn()).toBe(true);
  expect(fake.data.friendRequests).toHaveLength(1);
});

it("a missing invite secret never blocks sign-in", async () => {
  delete process.env.INVITE_TOKEN_SECRET;
  delete process.env.NEXTAUTH_SECRET;
  expect(await signIn()).toBe(true);
});

it("flag off: nothing is redeemed and the cookie is untouched", async () => {
  flags.social.invites = false;
  expect(await signIn()).toBe(true);
  expect(fake.data.friendRequests ?? []).toHaveLength(0);
  expect(store.get).not.toHaveBeenCalled();
  expect(store.delete).not.toHaveBeenCalled();
});

it("existing behaviour: DB error while creating the user still returns false", async () => {
  dbDown = true;
  expect(await signIn()).toBe(false);
});

it("existing behaviour: non-Google providers are untouched", async () => {
  expect(await (authOptions.callbacks.signIn as any)({ user: { email: EMAIL }, account: { provider: "credentials" } })).toBe(true);
  expect(store.get).not.toHaveBeenCalled();
});

it("no token, hash or email in log calls", async () => {
  redeemMode = "throw";
  await signIn();
  const logged = JSON.stringify(mockLogError.mock.calls.map((c) => [c[0], c[2]]));
  expect(logged).not.toContain(token);
  expect(logged).not.toContain(hashToken(token));
  expect(logged).not.toContain("guser");
});
