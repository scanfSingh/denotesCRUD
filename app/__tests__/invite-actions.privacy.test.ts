/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));

const mockInfo = jest.fn();
const mockWarn = jest.fn();
const mockErrorLogger = jest.fn();
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: (...a: unknown[]) => mockWarn(...a),
  logger: {
    info: (...a: unknown[]) => mockInfo(...a),
    warn: (...a: unknown[]) => mockWarn(...a),
    error: (...a: unknown[]) => mockErrorLogger(...a),
  },
}));
const mockUserId = jest.fn();
jest.mock("@/app/actions", () => ({ getCurrentUserId: () => mockUserId() }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { social: { invites: true } } }));
const mockSendInvite = jest.fn();
const mockConfigured = jest.fn();
jest.mock("@/lib/email", () => ({
  isEmailConfigured: () => mockConfigured(),
  sendInviteEmail: (...a: unknown[]) => mockSendInvite(...a),
  sendFriendRequestEmail: jest.fn().mockResolvedValue(true),
}));
const mockRevalidate = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => mockRevalidate(...a) }));
jest.mock("next/headers", () => ({ cookies: async () => ({ set: jest.fn(), get: jest.fn(), delete: jest.fn() }) }));

let fake: ReturnType<typeof createFakeDb>;
let down = false;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => {
      if (down) throw new Error("mongo down");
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
} from "../invite-actions";
import { generateEmailToken, hashToken, hmacEmail } from "@/lib/invites/token";

const ME = new ObjectId();
const OTHER = new ObjectId();
const EMAIL = "newbie@private-corp.com";
let consoleSpies: jest.SpyInstance[];

beforeEach(() => {
  jest.clearAllMocks();
  down = false;
  process.env.INVITE_TOKEN_SECRET = "test-secret";
  process.env.NEXTAUTH_URL = "https://denotes.test";
  mockUserId.mockResolvedValue(String(ME));
  mockConfigured.mockReturnValue(true);
  mockSendInvite.mockResolvedValue(true);
  fake = createFakeDb({
    users: [
      { _id: ME, name: "Me Self", email: "me.self@mine.com" },
      { _id: OTHER, name: "Other", email: "other@example.com" },
    ],
  });
  consoleSpies = (["log", "warn", "error", "info", "debug"] as const).map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => consoleSpies.forEach((s) => s.mockRestore()));

function everything() {
  return JSON.stringify([
    mockInfo.mock.calls,
    mockWarn.mock.calls,
    mockErrorLogger.mock.calls,
    mockLogError.mock.calls.map((c) => [c[0], c[2], c[1] instanceof Error ? c[1].message : c[1]]),
    consoleSpies.map((s) => s.mock.calls),
    mockRevalidate.mock.calls,
  ]);
}

it("no logs, console output or revalidate args contain the email, token, token hash or email hash", async () => {
  const secrets: string[] = ["private-corp", EMAIL, hmacEmail(EMAIL)];
  const responses: unknown[] = [];

  responses.push(await createEmailInvite(EMAIL));
  const token = (mockSendInvite.mock.calls[0][2] as string).split("/").pop()!;
  secrets.push(token, hashToken(token));

  responses.push(await createEmailInvite(EMAIL)); // dedupe
  mockConfigured.mockReturnValue(false);
  responses.push(await createEmailInvite("failed@private-corp.com")); // SMTP unavailable
  mockConfigured.mockReturnValue(true);
  responses.push(await createEmailInvite("other@example.com")); // existing user

  const link: any = await getMyInviteLink();
  const linkToken = link.url.split("/").pop();
  secrets.push(linkToken, hashToken(linkToken));
  responses.push(await regenerateInviteLink());
  responses.push(await listMyInvites());

  mockUserId.mockResolvedValue(String(OTHER));
  responses.push(await redeemInviteAction(generateEmailToken()));
  mockUserId.mockResolvedValue(String(ME));

  down = true; // DB error paths
  responses.push(await createEmailInvite(EMAIL));
  responses.push(await getMyInviteLink());
  responses.push(await listMyInvites());
  responses.push(await revokeInvite(String(new ObjectId())));
  responses.push(await redeemInviteAction(token));

  const out = everything();
  for (const s of secrets) expect(out).not.toContain(s);
  expect(mockLogError).toHaveBeenCalled();
  for (const call of mockRevalidate.mock.calls) expect(call).toEqual(["/friends"]);
  expect(mockRevalidate).toHaveBeenCalled();

  // Only the owner's link response may contain a raw token.
  const serialised = responses.filter((r) => r !== link).map((r) => JSON.stringify(r));
  for (const text of serialised) {
    expect(text).not.toContain("private-corp");
    expect(text).not.toContain(hmacEmail(EMAIL));
    expect(text).not.toContain(token);
  }
});

it("SMTP failure path logs nothing sensitive and returns the fallback", async () => {
  mockSendInvite.mockRejectedValue(new Error(`smtp rejected ${EMAIL}`));
  const res = await createEmailInvite(EMAIL);
  expect(res).toEqual({ success: false, error: "We couldn't send the email. You can share your invite link instead." });
  expect(everything()).not.toContain("private-corp");
});

it("listMyInvites exposes only the whitelisted keys and never hashes or ids of other users", async () => {
  await createEmailInvite(EMAIL);
  await getMyInviteLink();
  const list = await listMyInvites();
  const allowed = ["_id", "type", "status", "maskedEmail", "createdAt", "expiresAt", "uses", "cap"];
  for (const v of list) expect(Object.keys(v).every((k) => allowed.includes(k))).toBe(true);
  const json = JSON.stringify(list);
  expect(json).not.toContain("private-corp");
  expect(json).not.toContain(hmacEmail(EMAIL));
  expect(json).not.toContain(String(ME));
  expect(json).not.toMatch(/[0-9a-f]{64}/);
});

it("existing-user response contains no email, masked email, id or name", async () => {
  const res = await createEmailInvite("other@example.com");
  const json = JSON.stringify(res);
  expect(json).not.toMatch(/@|\*\*\*|Other/);
  expect(json).not.toContain(String(OTHER));
});
