/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));

const mockInfo = jest.fn();
const mockWarn = jest.fn();
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logger: { info: (...a: unknown[]) => mockInfo(...a), warn: (...a: unknown[]) => mockWarn(...a), error: jest.fn() },
  logError: (...a: unknown[]) => mockLogError(...a),
}));

let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => fake.db }) },
}));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { redeemEmailInvitesForUser, redeemInvite, redeemPendingInviteHash } from "../redeem";
import { generateEmailToken, hashToken, hmacEmail } from "../token";

const INVITER = new ObjectId();
const USER = new ObjectId();
const USER2 = new ObjectId();
const USER3 = new ObjectId();
const NOW = new Date("2026-06-01T12:00:00Z");
const EMAIL = "newbie@private-corp.com";

const user = (id: ObjectId, email: string, name = "N") => ({ _id: id, email, name });

function emailInvite(token: string, over: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(),
    inviterId: INVITER,
    type: "email",
    tokenHash: hashToken(token),
    status: "pending",
    createdAt: NOW,
    expiresAt: new Date(NOW.getTime() + 5 * 86400000),
    inviteeEmailHash: hmacEmail(EMAIL),
    inviteeEmailMasked: "n***@p***.com",
    ...over,
  };
}
function linkInvite(token: string, over: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(),
    inviterId: INVITER,
    type: "link",
    tokenHash: hashToken(token),
    status: "active",
    createdAt: NOW,
    expiresAt: new Date(NOW.getTime() + 5 * 86400000),
    linkNonce: "n",
    uses: 0,
    cap: 25,
    redeemedBy: [] as ObjectId[],
    ...over,
  };
}
const baseUsers = () => [
  user(INVITER, "inviter@example.com", "Inviter"),
  user(USER, EMAIL, "Newbie"),
  user(USER2, "two@example.com"),
  user(USER3, "three@example.com"),
];

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  process.env.INVITE_TOKEN_SECRET = "test-secret";
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

const red = (token: string, userId = USER, userEmail: string | null = EMAIL) =>
  redeemInvite({ tokenHash: hashToken(token), userId: String(userId), userEmail });

describe("email invites", () => {
  it("redeems once for the invited address and creates one pending request from the inviter", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t)] });
    expect(await red(t)).toBe("sent");
    expect(fake.data.friendRequests).toHaveLength(1);
    expect(String(fake.data.friendRequests[0].from)).toBe(String(INVITER));
    expect(String(fake.data.friendRequests[0].to)).toBe(String(USER));
    expect(fake.data.friendRequests[0].status).toBe("pending");
    expect(fake.data.invites[0].status).toBe("accepted");
    expect(await red(t)).toBe("invalid");
    expect(fake.data.friendRequests).toHaveLength(1);
  });

  it("different verified email gets invalid and no request", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t)] });
    expect(await red(t, USER2, "two@example.com")).toBe("invalid");
    expect(fake.data.friendRequests ?? []).toHaveLength(0);
    expect(fake.data.invites[0].status).toBe("pending");
  });

  it("email case differences still match", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t)] });
    expect(await red(t, USER, "  NEWBIE@Private-Corp.com ")).toBe("sent");
  });

  it("missing email never redeems an email-bound invite", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t)] });
    expect(await red(t, USER, null)).toBe("invalid");
  });

  it("inviter redeeming their own invite is self", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t, { inviteeEmailHash: hmacEmail("inviter@example.com") })] });
    expect(await red(t, INVITER, "inviter@example.com")).toBe("self");
    expect(fake.data.friendRequests ?? []).toHaveLength(0);
  });

  it.each([
    ["revoked", { status: "revoked" }],
    ["accepted", { status: "accepted" }],
    ["expired by date", { expiresAt: new Date(NOW.getTime() - 1000) }],
    ["expired status", { status: "expired" }],
  ])("%s tokens are rejected", async (_n, over) => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t, over)] });
    expect(await red(t)).toBe("invalid");
    expect(fake.data.friendRequests ?? []).toHaveLength(0);
  });

  it("already friends consumes nothing but stops the invite being pending", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({
      users: baseUsers(),
      invites: [emailInvite(t)],
      friendRequests: [{ _id: new ObjectId(), from: USER, to: INVITER, status: "accepted" }],
    });
    expect(await red(t)).toBe("already_friends");
    expect(fake.data.friendRequests).toHaveLength(1);
    expect(fake.data.invites[0].status).toBe("accepted");
  });

  it("already pending (either direction) creates no second request", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({
      users: baseUsers(),
      invites: [emailInvite(t)],
      friendRequests: [{ _id: new ObjectId(), from: USER, to: INVITER, status: "pending" }],
    });
    expect(await red(t)).toBe("already_pending");
    expect(fake.data.friendRequests).toHaveLength(1);
  });

  it("a lost race (second claim matches nothing) creates a single request", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t)] });
    const [a, b] = await Promise.all([red(t), red(t)]);
    expect([a, b].filter((x) => x === "sent")).toHaveLength(1);
    expect(fake.data.friendRequests).toHaveLength(1);
  });

  it("rolls the claim back when request creation fails", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t)] });
    fake.state.failOn = (op) => op.collection === "friendRequests" && op.method === "insertOne";
    expect(await red(t)).toBe("invalid");
    expect(fake.data.invites[0].status).toBe("pending");
    expect(fake.data.invites[0].acceptedBy).toBeUndefined();
    fake.state.failOn = null;
    expect(await red(t)).toBe("sent");
  });
});

describe("link invites", () => {
  it("many different users can redeem; uses counts and each gets a request", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [linkInvite(t)] });
    expect(await red(t, USER, "x@y.co")).toBe("sent");
    expect(await red(t, USER2, "x@y.co")).toBe("sent");
    expect(await red(t, USER3, "x@y.co")).toBe("sent");
    expect(fake.data.friendRequests).toHaveLength(3);
    expect(fake.data.invites[0].uses).toBe(3);
    expect(fake.data.invites[0].status).toBe("active");
  });

  it("the same user twice is already_redeemed and uses is unchanged", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [linkInvite(t)] });
    await red(t, USER);
    // Friend request rejected so only redeemedBy blocks a second use.
    fake.data.friendRequests[0].status = "rejected";
    expect(await red(t, USER)).toBe("already_redeemed");
    expect(fake.data.invites[0].uses).toBe(1);
    expect(fake.data.friendRequests).toHaveLength(1);
  });

  it("refuses at the cap of 25", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [linkInvite(t, { uses: 25 })] });
    expect(await red(t, USER)).toBe("invalid");
    expect(fake.data.friendRequests ?? []).toHaveLength(0);
  });

  it("revoked and expired links are rejected", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [linkInvite(t, { status: "revoked" })] });
    expect(await red(t)).toBe("invalid");
    fake = createFakeDb({ users: baseUsers(), invites: [linkInvite(t, { expiresAt: new Date(NOW.getTime() - 1) })] });
    expect(await red(t)).toBe("invalid");
  });

  it("inviter redeeming own link is self; friends or pending consume no use", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({
      users: baseUsers(),
      invites: [linkInvite(t)],
      friendRequests: [
        { _id: new ObjectId(), from: INVITER, to: USER2, status: "accepted" },
        { _id: new ObjectId(), from: USER3, to: INVITER, status: "pending" },
      ],
    });
    expect(await red(t, INVITER)).toBe("self");
    expect(await red(t, USER2)).toBe("already_friends");
    expect(await red(t, USER3)).toBe("already_pending");
    expect(fake.data.invites[0].uses).toBe(0);
  });

  it("rolls back uses and redeemedBy when request creation fails", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [linkInvite(t)] });
    fake.state.failOn = (op) => op.collection === "friendRequests" && op.method === "insertOne";
    expect(await red(t)).toBe("invalid");
    expect(fake.data.invites[0].uses).toBe(0);
    expect(fake.data.invites[0].redeemedBy).toHaveLength(0);
  });

  it("claim filter has the atomic guards", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [linkInvite(t)] });
    await red(t);
    const claim = fake.ops.find((o) => o.collection === "invites" && o.method === "updateOne")!;
    expect(claim.filter).toMatchObject({ status: "active", uses: { $lt: 25 } });
    expect(claim.filter).toHaveProperty("redeemedBy");
    expect(claim.filter).toHaveProperty("expiresAt");
  });
});

describe("token handling", () => {
  it("looks up by tokenHash only, never by the raw token", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t)] });
    await red(t);
    const lookup = fake.ops.find((o) => o.collection === "invites" && o.method === "findOne")!;
    expect(lookup.filter).toEqual({ tokenHash: hashToken(t) });
    expect(JSON.stringify(fake.data)).not.toContain(t);
  });

  it("malformed hashes are rejected before Mongo", async () => {
    fake = createFakeDb({ users: baseUsers() });
    for (const bad of ["", "abc", "z".repeat(64), "a".repeat(10000), { $ne: 1 } as unknown as string]) {
      expect(await redeemInvite({ tokenHash: bad, userId: String(USER), userEmail: EMAIL })).toBe("invalid");
    }
    expect(await redeemInvite({ tokenHash: "a".repeat(64), userId: "not-an-id", userEmail: EMAIL })).toBe("invalid");
    expect(fake.ops).toHaveLength(0);
  });

  it("an unknown token misses", async () => {
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(generateEmailToken())] });
    expect(await red(generateEmailToken())).toBe("invalid");
  });
});

describe("pendingInviteHash and email sweep", () => {
  it("redeemPendingInviteHash redeems a stored hash for the verified user", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [linkInvite(t)] });
    const out = await redeemPendingInviteHash({ pendingInviteHash: hashToken(t), userId: String(USER), userEmail: EMAIL });
    expect(out).toBe("sent");
    expect(await redeemPendingInviteHash({ pendingInviteHash: null, userId: String(USER), userEmail: EMAIL })).toBe("invalid");
  });

  it("sweep redeems pending email invites for the verified address without a token", async () => {
    const t1 = generateEmailToken();
    const inviter2 = new ObjectId();
    fake = createFakeDb({
      users: [...baseUsers(), user(inviter2, "inv2@example.com")],
      invites: [
        emailInvite(t1),
        emailInvite(generateEmailToken(), { inviterId: inviter2 }),
        emailInvite(generateEmailToken(), { inviteeEmailHash: hmacEmail("other@example.com") }),
        emailInvite(generateEmailToken(), { status: "revoked" }),
      ],
    });
    const out = await redeemEmailInvitesForUser({ userId: String(USER), email: EMAIL });
    expect(out).toEqual(["sent", "sent"]);
    expect(fake.data.friendRequests).toHaveLength(2);
  });

  it("sweep caps at 10 per run", async () => {
    const inviters = Array.from({ length: 12 }, () => new ObjectId());
    fake = createFakeDb({
      users: [...baseUsers(), ...inviters.map((i) => user(i, `i${String(i)}@example.com`))],
      invites: inviters.map((i) => emailInvite(generateEmailToken(), { inviterId: i })),
    });
    const out = await redeemEmailInvitesForUser({ userId: String(USER), email: EMAIL });
    expect(out).toHaveLength(10);
  });

  it("sweep never throws when the secret is missing or the db fails", async () => {
    fake = createFakeDb({ users: baseUsers() });
    delete process.env.INVITE_TOKEN_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    await expect(redeemEmailInvitesForUser({ userId: String(USER), email: EMAIL })).resolves.toEqual([]);
    process.env.INVITE_TOKEN_SECRET = "test-secret";
    fake.state.failOn = () => true;
    await expect(redeemEmailInvitesForUser({ userId: String(USER), email: EMAIL })).resolves.toEqual([]);
  });
});

describe("logging", () => {
  it("never logs the email, raw token, token hash or email hash on any path", async () => {
    const t = generateEmailToken();
    fake = createFakeDb({ users: baseUsers(), invites: [emailInvite(t), linkInvite(generateEmailToken())] });
    await red(t);
    await red(t);
    await red(generateEmailToken());
    fake.state.failOn = (op) => op.collection === "friendRequests" && op.method === "insertOne";
    const t2 = generateEmailToken();
    fake.data.invites.push(emailInvite(t2));
    await red(t2);
    fake.state.failOn = () => true;
    await red(t);
    await redeemEmailInvitesForUser({ userId: String(USER), email: EMAIL });

    const logged = JSON.stringify([mockInfo.mock.calls, mockWarn.mock.calls, mockLogError.mock.calls.map((c) => [c[0], c[2]])]);
    for (const secret of [EMAIL, "private-corp", t, t2, hashToken(t), hashToken(t2), hmacEmail(EMAIL)]) {
      expect(logged).not.toContain(secret);
    }
    expect(mockInfo.mock.calls.length).toBeGreaterThan(0);
  });
});
