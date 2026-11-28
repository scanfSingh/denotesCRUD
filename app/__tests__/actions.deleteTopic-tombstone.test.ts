const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));

const topics = { findOne: jest.fn(), updateMany: jest.fn(), deleteOne: jest.fn() };
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => topics }) }) },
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
const mockReindex = jest.fn();
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: (...a: unknown[]) => mockReindex(...a) }));
const mockAddKey = jest.fn();
jest.mock("@/lib/jobReady/stateStore", () => ({ addDismissedCvKey: (...a: unknown[]) => mockAddKey(...a) }));

import { deleteTopic } from "../actions";

const UID = "507f1f77bcf86cd799439011";

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: UID } });
  topics.updateMany.mockResolvedValue({});
  topics.deleteOne.mockResolvedValue({ deletedCount: 1 });
  mockAddKey.mockResolvedValue(true);
});

describe("deleteTopic tombstones", () => {
  it("records the cvKey of a source:cv topic for the session user", async () => {
    topics.findOne.mockResolvedValue({ source: "cv", cvKey: "react" });
    expect(await deleteTopic("507f1f77bcf86cd799439099")).toEqual({ success: true });
    expect(mockAddKey).toHaveBeenCalledWith(UID, "react");
    // the topic is looked up scoped by the session user
    expect(topics.findOne.mock.calls[0][0].userId.toString()).toBe(UID);
    expect(mockReindex).toHaveBeenCalledWith(UID);
  });

  it("adds nothing for a normal topic", async () => {
    topics.findOne.mockResolvedValue({ title: "x" });
    expect(await deleteTopic("507f1f77bcf86cd799439099")).toEqual({ success: true });
    expect(mockAddKey).not.toHaveBeenCalled();
  });

  it("adds nothing when the topic was not found", async () => {
    topics.findOne.mockResolvedValue(null);
    topics.deleteOne.mockResolvedValue({ deletedCount: 0 });
    expect(await deleteTopic("507f1f77bcf86cd799439099")).toEqual({ success: false, error: "Topic not found" });
    expect(mockAddKey).not.toHaveBeenCalled();
  });

  it("still succeeds when the tombstone write fails", async () => {
    topics.findOne.mockResolvedValue({ source: "cv", cvKey: "react" });
    mockAddKey.mockRejectedValue(new Error("mongo hiccup"));
    expect(await deleteTopic("507f1f77bcf86cd799439099")).toEqual({ success: true });
    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(mockReindex).toHaveBeenCalledWith(UID);
  });

  it("does not tombstone when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);
    expect(await deleteTopic("507f1f77bcf86cd799439099")).toEqual({ success: false, error: "Unauthorized" });
    expect(mockAddKey).not.toHaveBeenCalled();
  });
});
