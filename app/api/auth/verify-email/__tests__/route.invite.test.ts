/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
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

let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => fake.db }) },
}));
const mockRedeemPending = jest.fn();
const mockSweep = jest.fn();
let useRealRedeem = true;
jest.mock("@/lib/invites/redeem", () => {
  const actual = jest.requireActual("@/lib/invites/redeem");
  return {
    ...actual,
    redeemPendingInviteHash: (...a: unknown[]) => (useRealRedeem ? actual.redeemPendingInviteHash(...a) : mockRedeemPending(...a)),
    redeemEmailInvitesForUser: (...a: unknown[]) => (useRealRedeem ? actual.redeemEmailInvitesForUser(...a) : mockSweep(...a)),
  };
});

import { NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { GET } from "../route";
import { generateEmailToken, hashToken, hmacEmail } from "@/lib/invites/token";

const INVITER = new ObjectId();
const USER = new ObjectId();
const NOW = new Date();
const EMAIL = "new@example.com";
const link = generateEmailToken();

const req = (t = "vtoken") => new NextRequest(`https://denotes.test/api/auth/verify-email?token=${t}`);
const location = (r: Response) => new URL(r.headers.get("location")!).pathname + new URL(r.headers.get("location")!).search;

beforeEach(() => {
  jest.clearAllMocks();
  useRealRedeem = true;
  flags.social.invites = true;
  process.env.INVITE_TOKEN_SECRET = "test-secret";
  fake = createFakeDb({
    users: [
      { _id: INVITER, name: "Inviter", email: "inviter@example.com", emailVerified: true },
      {
        _id: USER, name: "New", email: EMAIL, emailVerified: false, verificationToken: "vtoken",
        verificationTokenExpiry: new Date(Date.now() + 86400000), pendingInviteHash: hashToken(link),
      },
    ],
    invites: [
      {
        _id: new ObjectId(), inviterId: INVITER, type: "link", status: "active", tokenHash: hashToken(link),
        createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), uses: 0, cap: 25, redeemedBy: [],
      },
    ],
  });
});

it("creates exactly one pending request after verification and clears pendingInviteHash", async () => {
  const res = await GET(req());
  expect(location(res)).toBe("/login?verified=true");
  const user = fake.data.users.find((u) => String(u._id) === String(USER))!;
  expect(user.emailVerified).toBe(true);
  expect(user.pendingInviteHash).toBeUndefined();
  expect(fake.data.friendRequests).toHaveLength(1);
  expect(String(fake.data.friendRequests[0].from)).toBe(String(INVITER));
  expect(String(fake.data.friendRequests[0].to)).toBe(String(USER));
  expect(fake.data.friendRequests[0].status).toBe("pending");
});

it("opening the link a second time finds no user and creates nothing more", async () => {
  await GET(req());
  const res = await GET(req());
  expect(location(res)).toBe("/login?error=invalid-token");
  expect(fake.data.friendRequests).toHaveLength(1);
});

it("the request is not created before verification (invalid or expired token)", async () => {
  const res = await GET(req("wrong"));
  expect(location(res)).toBe("/login?error=invalid-token");
  fake.data.users[1].verificationTokenExpiry = new Date(Date.now() - 1000);
  expect(location(await GET(req()))).toBe("/login?error=token-expired");
  expect(fake.data.friendRequests ?? []).toHaveLength(0);
});

it("redirect is unchanged even when redeem throws", async () => {
  useRealRedeem = false;
  mockRedeemPending.mockRejectedValue(new Error("boom"));
  mockSweep.mockRejectedValue(new Error("boom"));
  const res = await GET(req());
  expect(location(res)).toBe("/login?verified=true");
  expect(fake.data.users[1].emailVerified).toBe(true);
});

it("email-match invites redeem without any token", async () => {
  fake.data.users[1].pendingInviteHash = undefined;
  fake.data.invites = [
    {
      _id: new ObjectId(), inviterId: INVITER, type: "email", status: "pending", tokenHash: hashToken(generateEmailToken()),
      createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), inviteeEmailHash: hmacEmail(EMAIL),
    },
  ];
  expect(location(await GET(req()))).toBe("/login?verified=true");
  expect(fake.data.friendRequests).toHaveLength(1);
  expect(fake.data.invites[0].status).toBe("accepted");
});

it("flag off: verification works and invites are untouched", async () => {
  flags.social.invites = false;
  expect(location(await GET(req()))).toBe("/login?verified=true");
  expect(fake.data.friendRequests ?? []).toHaveLength(0);
});

it("an email-bound token saved by a different address does not redeem", async () => {
  const t = generateEmailToken();
  fake.data.invites = [
    {
      _id: new ObjectId(), inviterId: INVITER, type: "email", status: "pending", tokenHash: hashToken(t),
      createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), inviteeEmailHash: hmacEmail("someone.else@example.com"),
    },
  ];
  fake.data.users[1].pendingInviteHash = hashToken(t);
  expect(location(await GET(req()))).toBe("/login?verified=true");
  expect(fake.data.friendRequests ?? []).toHaveLength(0);
  expect(fake.data.invites[0].status).toBe("pending");
});

it("a link of an account that is being deleted changes nothing and goes to the login message", async () => {
  Object.assign(fake.data.users[1], { deletingAt: NOW });
  const res = await GET(req());
  expect(location(res)).toBe("/login?error=account-deleting");
  expect(fake.ops.map((op) => op.method)).toEqual(["findOne"]);
});
