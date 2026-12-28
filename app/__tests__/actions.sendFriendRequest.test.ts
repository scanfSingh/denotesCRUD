/** @jest-environment node */
// Proves sendFriendRequest behaviour is unchanged after delegating to createPendingFriendRequest.
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
const mockSendFriendEmail = jest.fn().mockResolvedValue(true);
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: (...a: unknown[]) => mockSendFriendEmail(...a),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: jest.fn(),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: {} }));
const mockRevalidate = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => mockRevalidate(...a) }));

let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => fake.db }) },
}));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { acceptFriendRequest, rejectFriendRequest, removeFriend, sendFriendRequest } from "../actions";

// Fixed ids with letters, so uppercasing changes them.
const ME = new ObjectId("aaaaaaaaaaaaaaaaaaaaaaa1");
const OTHER = new ObjectId("bbbbbbbbbbbbbbbbbbbbbbb2");

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: String(ME) } });
  fake = createFakeDb({
    users: [
      { _id: ME, name: "Me", email: "me@example.com" },
      { _id: OTHER, name: "Other", email: "other@example.com" },
    ],
  });
});

it("unauthorized", async () => {
  mockAuth.mockResolvedValue(null);
  expect(await sendFriendRequest(String(OTHER))).toEqual({ success: false, error: "Unauthorized" });
});

it("self", async () => {
  expect(await sendFriendRequest(String(ME))).toEqual({
    success: false,
    error: "You cannot send a friend request to yourself",
  });
});

it.each([
  ["uppercase", String(ME).toUpperCase()],
  ["mixed case", "aAaAaAaAaAaAaAaAaAaAaAa1"],
])("self in %s is refused with no row, email or revalidate", async (_, id) => {
  expect(await sendFriendRequest(id)).toEqual({
    success: false,
    error: "You cannot send a friend request to yourself",
  });
  expect(fake.data.friendRequests ?? []).toHaveLength(0);
  expect(mockSendFriendEmail).not.toHaveBeenCalled();
  expect(mockRevalidate).not.toHaveBeenCalled();
});

it("an uppercase recipient creates one row from the caller to them", async () => {
  expect(await sendFriendRequest(String(OTHER).toUpperCase())).toEqual({ success: true });
  expect(fake.data.friendRequests).toHaveLength(1);
  expect(String(fake.data.friendRequests[0].from)).toBe(String(ME));
  expect(String(fake.data.friendRequests[0].to)).toBe(String(OTHER));
});

describe("stored self rows can still be cleared", () => {
  it("removeFriend deletes a self friendship", async () => {
    fake.data.friendRequests = [{ _id: new ObjectId(), from: ME, to: ME, status: "accepted" }];
    expect(await removeFriend(String(ME).toUpperCase())).toEqual({ success: true });
    expect(fake.data.friendRequests).toHaveLength(0);
  });

  it("rejectFriendRequest rejects a pending self request", async () => {
    const _id = new ObjectId();
    fake.data.friendRequests = [{ _id, from: ME, to: ME, status: "pending" }];
    expect(await rejectFriendRequest(String(_id))).toEqual({ success: true });
    expect(fake.data.friendRequests[0].status).toBe("rejected");
  });
});

describe("acceptFriendRequest", () => {
  it("refuses a stored self request and leaves it pending", async () => {
    const _id = new ObjectId();
    fake.data.friendRequests = [{ _id, from: ME, to: ME, status: "pending" }];
    expect(await acceptFriendRequest(String(_id))).toEqual({
      success: false,
      error: "You cannot accept a friend request from yourself",
    });
    expect(fake.data.friendRequests[0].status).toBe("pending");
    expect(fake.ops.filter((op) => op.method === "updateOne")).toHaveLength(0);
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("still accepts another user's request", async () => {
    const _id = new ObjectId();
    fake.data.friendRequests = [{ _id, from: OTHER, to: ME, status: "pending" }];
    expect(await acceptFriendRequest(String(_id))).toEqual({ success: true });
    expect(fake.data.friendRequests[0].status).toBe("accepted");
    expect(mockRevalidate).toHaveBeenCalledWith("/friends");
  });
});

it("unknown user", async () => {
  expect(await sendFriendRequest(String(new ObjectId()))).toEqual({ success: false, error: "User not found" });
});

it("already friends (either direction)", async () => {
  fake.data.friendRequests = [{ _id: new ObjectId(), from: OTHER, to: ME, status: "accepted" }];
  expect(await sendFriendRequest(String(OTHER))).toEqual({
    success: false,
    error: "You are already friends with this user",
  });
});

it("already sent", async () => {
  fake.data.friendRequests = [{ _id: new ObjectId(), from: ME, to: OTHER, status: "pending" }];
  expect(await sendFriendRequest(String(OTHER))).toEqual({ success: false, error: "Friend request already sent" });
});

it("already received", async () => {
  fake.data.friendRequests = [{ _id: new ObjectId(), from: OTHER, to: ME, status: "pending" }];
  expect(await sendFriendRequest(String(OTHER))).toEqual({
    success: false,
    error: "This user has already sent you a friend request",
  });
});

it("success inserts, emails the recipient and revalidates /friends", async () => {
  expect(await sendFriendRequest(String(OTHER))).toEqual({ success: true });
  expect(fake.data.friendRequests).toHaveLength(1);
  expect(mockSendFriendEmail).toHaveBeenCalledWith("other@example.com", "Other", "Me");
  expect(mockRevalidate).toHaveBeenCalledWith("/friends");
});

it("db errors map to the generic failure", async () => {
  fake.state.failOn = (op) => op.collection === "users";
  expect(await sendFriendRequest(String(OTHER))).toEqual({ success: false, error: "Failed to send friend request" });
});
