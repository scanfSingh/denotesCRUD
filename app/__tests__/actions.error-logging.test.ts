/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: jest.fn().mockRejectedValue(new Error("mongo down")) },
}));
jest.mock("mongodb", () => ({ ObjectId: class { constructor(public id?: string) {} toString() { return String(this.id); } } }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: {} }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: jest.fn(),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));

import { getTopics, getCurrentUserId } from "../actions";

beforeEach(() => jest.clearAllMocks());

it("getTopics logs scope + userId and returns the same fallback", async () => {
  mockAuth.mockResolvedValue({ user: { id: "507f1f77bcf86cd799439011" } });
  const res = await getTopics();
  expect(res).toEqual([]);
  expect(mockLogError).toHaveBeenCalledTimes(1);
  expect(mockLogError.mock.calls[0][0]).toBe("action/getTopics");
  expect(mockLogError.mock.calls[0][2]).toEqual({ userId: "507f1f77bcf86cd799439011" });
});

it("getCurrentUserId logs auth failures and returns null without leaking the session", async () => {
  mockAuth.mockRejectedValue(new Error("auth down"));
  expect(await getCurrentUserId()).toBeNull();
  expect(mockLogError.mock.calls[0][0]).toBe("action/getCurrentUserId");
});
