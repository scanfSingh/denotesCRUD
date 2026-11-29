/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const mockUserId = jest.fn();
jest.mock("@/app/actions", () => ({ getCurrentUserId: () => mockUserId() }));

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

const mockSendInvite = jest.fn();
const mockSendFriend = jest.fn();
const mockConfigured = jest.fn();
jest.mock("@/lib/email", () => ({
  isEmailConfigured: () => mockConfigured(),
  sendInviteEmail: (...a: unknown[]) => mockSendInvite(...a),
  sendFriendRequestEmail: (...a: unknown[]) => mockSendFriend(...a),
}));

const mockRevalidate = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => mockRevalidate(...a) }));
const cookieStore = { set: jest.fn(), get: jest.fn(), delete: jest.fn() };
jest.mock("next/headers", () => ({ cookies: async () => cookieStore }));

let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => {
      mockConnect();
      return { db: () => fake.db };
    },
  },
}));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import {
  createEmailInvite,
  getMyInviteLink,
  listMyInvites,
  redeemInviteAction,
  regenerateInviteLink,
  revokeInvite,
  stashInviteForOAuth,
} from "../invite-actions";
import { generateEmailToken, hashToken, hmacEmail } from "@/lib/invites/token";

const ME = new ObjectId();
const OTHER = new ObjectId();
const FRIEND = new ObjectId();
const NOW = new Date("2026-06-01T12:00:00Z");
const TARGET = "newbie@private-corp.com";

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  jest.clearAllMocks();
  flags.social.invites = true;
  process.env.INVITE_TOKEN_SECRET = "test-secret";
  process.env.NEXTAUTH_URL = "https://denotes.test";
  mockUserId.mockResolvedValue(String(ME));
  mockConfigured.mockReturnValue(true);
  mockSendInvite.mockResolvedValue(true);
  mockSendFriend.mockResolvedValue(true);
  fake = createFakeDb({
    users: [
      { _id: ME, name: "Me Self", email: "me.self@mine.com", emailVerified: true },
      { _id: OTHER, name: "Other", email: "other@example.com" },
      { _id: FRIEND, name: "Frank", email: "frank@gmail.com" },
    ],
  });
});
afterEach(() => jest.useRealTimers());

const invites = () => fake.data.invites ?? [];

describe("flag and auth", () => {
  it("every action refuses with Invites are disabled and never touches Mongo", async () => {
    flags.social.invites = false;
    const disabled = { success: false, error: "Invites are disabled" };
    expect(await createEmailInvite(TARGET)).toEqual(disabled);
    expect(await getMyInviteLink()).toEqual(disabled);
    expect(await regenerateInviteLink()).toEqual(disabled);
    expect(await revokeInvite(String(new ObjectId()))).toEqual(disabled);
    expect(await redeemInviteAction(generateEmailToken())).toEqual(disabled);
    expect(await listMyInvites()).toEqual([]);
    expect(await stashInviteForOAuth(generateEmailToken())).toEqual({ success: false });
    expect(mockConnect).not.toHaveBeenCalled();
    expect(mockUserId).not.toHaveBeenCalled();
  });

  it("unauthenticated callers get Unauthorized and no DB access", async () => {
    mockUserId.mockResolvedValue(null);
    const un = { success: false, error: "Unauthorized" };
    expect(await createEmailInvite(TARGET)).toEqual(un);
    expect(await getMyInviteLink()).toEqual(un);
    expect(await regenerateInviteLink()).toEqual(un);
    expect(await revokeInvite(String(new ObjectId()))).toEqual(un);
    expect(await redeemInviteAction(generateEmailToken())).toEqual(un);
    expect(await listMyInvites()).toEqual([]);
    expect(mockConnect).not.toHaveBeenCalled();
  });

  it("returns a generic error when no secret is configured", async () => {
    delete process.env.INVITE_TOKEN_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    expect(await createEmailInvite(TARGET)).toEqual({ success: false, error: "Something went wrong" });
    expect(await getMyInviteLink()).toEqual({ success: false, error: "Something went wrong" });
    expect(invites()).toHaveLength(0);
  });
});

describe("createEmailInvite validation", () => {
  it.each(["", "nope", "a@b.co, c@d.co", `${"a".repeat(250)}@b.co`, "a@b.co\r\nBcc: x@y.co", "a b@c.co"])(
    "rejects %j and sends nothing",
    async (bad) => {
      expect(await createEmailInvite(bad)).toEqual({ success: false, error: "Enter a valid email address" });
      expect(mockSendInvite).not.toHaveBeenCalled();
      expect(invites()).toHaveLength(0);
    }
  );

  it("valid address sends once and stores only hash and masked form", async () => {
    expect(await createEmailInvite(`  ${TARGET.toUpperCase()} `)).toEqual({ success: true, status: "sent" });
    expect(mockSendInvite).toHaveBeenCalledTimes(1);
    const [to, name, url] = mockSendInvite.mock.calls[0];
    expect(to).toBe(TARGET);
    expect(name).toBe("Me Self");
    expect(url).toMatch(/^https:\/\/denotes\.test\/invite\/[A-Za-z0-9_-]{43}$/);
    const token = url.split("/").pop();
    const doc = invites()[0];
    expect(doc.status).toBe("pending");
    expect(doc.tokenHash).toBe(hashToken(token));
    expect(doc.inviteeEmailHash).toBe(hmacEmail(TARGET));
    expect(doc.inviteeEmailMasked).toBe("n***@p***.com");
    expect(doc.expiresAt.getTime() - NOW.getTime()).toBe(14 * 86400000);
    const stored = JSON.stringify(doc);
    expect(stored).not.toContain(token);
    expect(stored).not.toContain("newbie");
    expect(mockRevalidate).toHaveBeenCalledWith("/friends");
  });
});

describe("self, existing user and ordering", () => {
  it("own address (any case) returns the self message and inserts nothing", async () => {
    expect(await createEmailInvite("ME.SELF@mine.com ")).toEqual({
      success: false,
      error: "That's your own email address.",
    });
    expect(invites()).toHaveLength(0);
    expect(mockSendInvite).not.toHaveBeenCalled();
  });

  it("existing user (case-insensitive): friend request, no invite email, audit doc, generic response", async () => {
    const res = await createEmailInvite("OTHER@Example.com");
    expect(res).toEqual({ success: true, status: "already_on_denotes_request_sent" });
    expect(mockSendInvite).not.toHaveBeenCalled();
    expect(fake.data.friendRequests).toHaveLength(1);
    expect(String(fake.data.friendRequests[0].to)).toBe(String(OTHER));
    expect(mockSendFriend).toHaveBeenCalledTimes(1);
    expect(invites()[0].status).toBe("accepted");
    const json = JSON.stringify(res);
    expect(json).not.toContain("@");
    expect(json).not.toContain(String(OTHER));
    expect(json).not.toContain("Other");
  });

  it("existing friend and pending map to calm statuses and consume nothing", async () => {
    fake.data.friendRequests = [
      { _id: new ObjectId(), from: ME, to: OTHER, status: "accepted" },
      { _id: new ObjectId(), from: FRIEND, to: ME, status: "pending" },
    ];
    expect(await createEmailInvite("other@example.com")).toEqual({ success: true, status: "already_friends" });
    expect(await createEmailInvite("frank@gmail.com")).toEqual({ success: true, status: "already_pending" });
    expect(invites()).toHaveLength(0);
    expect(mockSendFriend).not.toHaveBeenCalled();
    expect(fake.data.friendRequests).toHaveLength(2);
  });

  it("cap is checked before the existing-user lookup, dedupe after it", async () => {
    for (let i = 0; i < 10; i++) {
      fake.data.invites = [
        ...invites(),
        { _id: new ObjectId(), inviterId: ME, type: "email", status: "revoked", createdAt: NOW, tokenHash: `h${i}` },
      ];
    }
    fake.ops.length = 0;
    expect((await createEmailInvite("other@example.com")) as any).toMatchObject({ success: false });
    expect(fake.ops.some((o) => o.collection === "users" && o.filter && "email" in o.filter)).toBe(false);
    expect(fake.ops.some((o) => o.collection === "friendRequests")).toBe(false);
  });
});

describe("dedupe", () => {
  it("repeat invite (case/whitespace variants) is refused and sends once", async () => {
    expect(await createEmailInvite(TARGET)).toMatchObject({ success: true });
    for (const v of [TARGET, ` ${TARGET.toUpperCase()}`, `${TARGET} `]) {
      expect(await createEmailInvite(v)).toEqual({ success: false, error: "You've already invited this address." });
    }
    expect(mockSendInvite).toHaveBeenCalledTimes(1);
    expect(invites()).toHaveLength(1);
  });

  it("duplicate-key error from the partial unique index maps to the same message", async () => {
    const origCollection = fake.db.collection;
    fake.db.collection = (n: string) => {
      const c = origCollection(n);
      if (n === "invites") c.insertOne = async () => { throw Object.assign(new Error("E11000"), { code: 11000 }); };
      return c;
    };
    expect(await createEmailInvite(TARGET)).toEqual({ success: false, error: "You've already invited this address." });
    expect(mockSendInvite).not.toHaveBeenCalled();
  });

  it.each(["revoked", "accepted", "expired"])("a new invite sends after the earlier one is %s", async (status) => {
    await createEmailInvite(TARGET);
    invites()[0].status = status;
    expect(await createEmailInvite(TARGET)).toEqual({ success: true, status: "sent" });
    expect(mockSendInvite).toHaveBeenCalledTimes(2);
  });

  it("an earlier invite past its expiry no longer blocks and is marked expired", async () => {
    await createEmailInvite(TARGET);
    jest.setSystemTime(new Date(NOW.getTime() + 15 * 86400000));
    expect(await createEmailInvite(TARGET)).toEqual({ success: true, status: "sent" });
    expect(invites()[0].status).toBe("expired");
  });
});

describe("email delivery failure", () => {
  const FALLBACK = "We couldn't send the email. You can share your invite link instead.";

  it("not configured: invite removed, fallback message, retry works, cap unchanged", async () => {
    mockConfigured.mockReturnValue(false);
    expect(await createEmailInvite(TARGET)).toEqual({ success: false, error: FALLBACK });
    expect(mockSendInvite).not.toHaveBeenCalled();
    expect(invites()).toHaveLength(0);
    mockConfigured.mockReturnValue(true);
    expect(await createEmailInvite(TARGET)).toEqual({ success: true, status: "sent" });
    expect(invites()).toHaveLength(1);
  });

  it.each([["resolves false", () => Promise.resolve(false)], ["throws", () => Promise.reject(new Error("smtp"))]])(
    "send %s: invite removed with fallback message and no detail",
    async (_n, impl) => {
      mockSendInvite.mockImplementation(impl);
      const res = await createEmailInvite(TARGET);
      expect(res).toEqual({ success: false, error: FALLBACK });
      expect(invites()).toHaveLength(0);
      expect(JSON.stringify(res)).not.toMatch(/stack|smtp|EMAIL_/i);
    }
  );
});

describe("rate limits", () => {
  it("allows 10, refuses the 11th, then allows again after 24h plus 1s; other inviters unaffected", async () => {
    for (let i = 0; i < 10; i++) {
      expect(await createEmailInvite(`person${i}@example.org`)).toEqual({ success: true, status: "sent" });
    }
    mockSendInvite.mockClear();
    expect(await createEmailInvite("person10@example.org")).toEqual({
      success: false,
      error: "You've reached today's invite limit. Try again tomorrow.",
    });
    expect(mockSendInvite).not.toHaveBeenCalled();

    mockUserId.mockResolvedValue(String(OTHER));
    expect(await createEmailInvite("person10@example.org")).toEqual({ success: true, status: "sent" });

    mockUserId.mockResolvedValue(String(ME));
    jest.setSystemTime(new Date(NOW.getTime() + 86400000 + 1000));
    expect(await createEmailInvite("person10@example.org")).toEqual({ success: true, status: "sent" });
  });

  it("revoked and existing-user attempts count toward the cap, failed sends do not", async () => {
    for (let i = 0; i < 5; i++) await createEmailInvite(`p${i}@example.org`);
    for (const inv of invites().slice(0, 3)) await revokeInvite(String(inv._id));
    expect(await createEmailInvite("other@example.com")).toMatchObject({ status: "already_on_denotes_request_sent" });
    expect(await createEmailInvite("frank@gmail.com")).toMatchObject({ status: "already_on_denotes_request_sent" });
    mockConfigured.mockReturnValue(false);
    for (let i = 0; i < 3; i++) await createEmailInvite(`failed${i}@example.org`);
    mockConfigured.mockReturnValue(true);
    expect(invites()).toHaveLength(7);
    for (let i = 0; i < 3; i++) expect(await createEmailInvite(`more${i}@example.org`)).toMatchObject({ success: true });
    expect(await createEmailInvite("last@example.org")).toMatchObject({ success: false, error: expect.stringContaining("limit") });
  });

  it("the 6th link regeneration in 24h is refused", async () => {
    await getMyInviteLink();
    for (let i = 0; i < 5; i++) expect(await regenerateInviteLink()).toMatchObject({ success: true });
    expect(await regenerateInviteLink()).toMatchObject({ success: false });
    jest.setSystemTime(new Date(NOW.getTime() + 86400000 + 1000));
    expect(await regenerateInviteLink()).toMatchObject({ success: true });
  });
});

describe("personal invite link", () => {
  it("creates once, returns the identical URL on repeat, and stores hash and nonce only", async () => {
    const a: any = await getMyInviteLink();
    const b: any = await getMyInviteLink();
    expect(a.success).toBe(true);
    expect(a.url).toMatch(/^https:\/\/denotes\.test\/invite\/[A-Za-z0-9_-]{43}$/);
    expect(b.url).toBe(a.url);
    expect(invites()).toHaveLength(1);
    expect(invites()[0]).toMatchObject({ type: "link", status: "active", uses: 0, cap: 25 });
    expect(invites()[0].expiresAt.getTime() - NOW.getTime()).toBe(14 * 86400000);
    const token = a.url.split("/").pop();
    expect(invites()[0].tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(invites()[0])).not.toContain(token);
  });

  it("regenerate revokes the old link and the new URL differs", async () => {
    const a: any = await getMyInviteLink();
    const b: any = await regenerateInviteLink();
    expect(b.url).not.toBe(a.url);
    expect(invites().filter((i) => i.status === "active")).toHaveLength(1);
    expect(invites().filter((i) => i.status === "revoked")).toHaveLength(1);
  });

  it("an expired active link is replaced", async () => {
    const a: any = await getMyInviteLink();
    jest.setSystemTime(new Date(NOW.getTime() + 15 * 86400000));
    const b: any = await getMyInviteLink();
    expect(b.url).not.toBe(a.url);
    expect(invites().filter((i) => i.status === "active")).toHaveLength(1);
  });
});

describe("list and revoke", () => {
  it("lists only my invites newest first, with whitelisted keys", async () => {
    await createEmailInvite(TARGET);
    await getMyInviteLink();
    fake.data.invites.push({
      _id: new ObjectId(), inviterId: OTHER, type: "email", status: "pending", tokenHash: "x",
      createdAt: NOW, expiresAt: NOW, inviteeEmailMasked: "o***@x.com", inviteeEmailHash: "h",
    });
    const list: any[] = await listMyInvites();
    expect(list).toHaveLength(2);
    for (const v of list) {
      expect(Object.keys(v).every((k) => ["_id", "type", "status", "maskedEmail", "createdAt", "expiresAt", "uses", "cap"].includes(k))).toBe(true);
    }
    expect(list.find((v) => v.type === "email").maskedEmail).toBe("n***@p***.com");
  });

  it("revoke works, is idempotent, and rejects invalid ids", async () => {
    await createEmailInvite(TARGET);
    const id = String(invites()[0]._id);
    expect(await revokeInvite(id)).toEqual({ success: true });
    expect(invites()[0].status).toBe("revoked");
    expect(await revokeInvite(id)).toEqual({ success: true });
    expect(await revokeInvite("not-an-id")).toEqual({ success: false, error: "Invite not found" });
    expect(await revokeInvite(String(new ObjectId()))).toEqual({ success: false, error: "Invite not found" });
  });

  it("user B cannot revoke user A's invite", async () => {
    await createEmailInvite(TARGET);
    const id = String(invites()[0]._id);
    mockUserId.mockResolvedValue(String(OTHER));
    expect(await revokeInvite(id)).toEqual({ success: false, error: "Invite not found" });
    expect(invites()[0].status).toBe("pending");
  });
});

describe("scoping by inviterId", () => {
  it("every invites query made for the current user includes inviterId", async () => {
    fake.ops.length = 0;
    await createEmailInvite(TARGET);
    await createEmailInvite("other@example.com");
    await getMyInviteLink();
    await regenerateInviteLink();
    await listMyInvites();
    await revokeInvite(String(invites()[0]._id));
    mockUserId.mockResolvedValue(String(OTHER));
    await revokeInvite(String(invites()[0]._id));
    const mine = fake.ops.filter((o) => o.collection === "invites" && o.method !== "insertOne" && o.method !== "createIndex");
    expect(mine.length).toBeGreaterThan(5);
    for (const op of mine) {
      expect(op.filter).toBeDefined();
      expect(op.filter).toHaveProperty("inviterId");
      expect([String(ME), String(OTHER)]).toContain(String(op.filter!.inviterId));
    }
  });
});

describe("redeemInviteAction", () => {
  it("rejects malformed and unknown tokens with the one generic message", async () => {
    const msg = { success: false, error: "This invite link isn't valid anymore" };
    expect(await redeemInviteAction("short")).toEqual(msg);
    expect(await redeemInviteAction(generateEmailToken())).toEqual(msg);
  });

  it("redeems a link for the signed-in user, once, with calm repeat messages", async () => {
    mockUserId.mockResolvedValue(String(OTHER));
    fake.data.invites = [];
    const token = generateEmailToken();
    fake.data.invites.push({
      _id: new ObjectId(), inviterId: ME, type: "link", status: "active", tokenHash: hashToken(token),
      createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), uses: 0, cap: 25, redeemedBy: [],
    });
    expect(await redeemInviteAction(token)).toEqual({ success: true, outcome: "sent" });
    expect(fake.data.friendRequests).toHaveLength(1);
    expect(await redeemInviteAction(token)).toEqual({ success: true, outcome: "already_redeemed" });
    expect(fake.data.friendRequests).toHaveLength(1);
    mockUserId.mockResolvedValue(String(ME));
    expect(await redeemInviteAction(token)).toEqual({ success: true, outcome: "self" });
  });

  it("an email invite redeems only for the invited address", async () => {
    const token = generateEmailToken();
    fake.data.invites = [{
      _id: new ObjectId(), inviterId: ME, type: "email", status: "pending", tokenHash: hashToken(token),
      createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), inviteeEmailHash: hmacEmail("other@example.com"),
    }];
    mockUserId.mockResolvedValue(String(FRIEND));
    expect(await redeemInviteAction(token)).toEqual({ success: false, error: "This invite link isn't valid anymore" });
    mockUserId.mockResolvedValue(String(OTHER));
    expect(await redeemInviteAction(token)).toEqual({ success: true, outcome: "sent" });
  });
});

describe("stashInviteForOAuth", () => {
  it("sets the cookie only for a usable token and needs no session", async () => {
    mockUserId.mockResolvedValue(null);
    const token = generateEmailToken();
    fake.data.invites = [{
      _id: new ObjectId(), inviterId: ME, type: "link", status: "active", tokenHash: hashToken(token),
      createdAt: NOW, expiresAt: new Date(NOW.getTime() + 86400000), uses: 0, cap: 25, redeemedBy: [],
    }];
    expect(await stashInviteForOAuth(token)).toEqual({ success: true });
    expect(cookieStore.set).toHaveBeenCalledWith("denotes_invite", token, expect.objectContaining({ httpOnly: true, sameSite: "lax", maxAge: 3600, path: "/" }));
    cookieStore.set.mockClear();
    expect(await stashInviteForOAuth(generateEmailToken())).toEqual({ success: false });
    expect(await stashInviteForOAuth("bad")).toEqual({ success: false });
    fake.data.invites[0].status = "revoked";
    expect(await stashInviteForOAuth(token)).toEqual({ success: false });
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
});
