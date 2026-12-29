/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));

const topics = { findOne: jest.fn(), find: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() };
const notes = { deleteMany: jest.fn() };
const sharedTopics = { updateMany: jest.fn() };
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({
      db: () => ({
        collection: (name: string) => ({ topics, notes, sharedTopics })[name],
      }),
    }),
  },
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

import { revalidatePath } from "next/cache";
import { deleteTopic } from "../actions";

const UID = "507f1f77bcf86cd799439011";
const A = "507f1f77bcf86cd799439099";
const B = "507f1f77bcf86cd7994390b2";
const C = "507f1f77bcf86cd7994390c3";

type Child = { _id: string; source?: string; cvKey?: string };

/** Child lookups answer from `tree`, keyed by the parent ids in the filter. */
const withTree = (tree: Record<string, Child[]>) =>
  topics.find.mockImplementation((filter: { parentTopicId: { $in: unknown[] } }) => ({
    toArray: async () => {
      const parents = Array.from(new Set(filter.parentTopicId.$in.map(String)));
      return parents.flatMap((p) => tree[p] ?? []);
    },
  }));

const strings = (values: unknown[]) => values.filter((v) => typeof v === "string");
const others = (values: unknown[]) => values.filter((v) => typeof v !== "string").map(String);

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: UID } });
  topics.updateMany.mockResolvedValue({});
  topics.deleteMany.mockResolvedValue({ deletedCount: 1 });
  notes.deleteMany.mockResolvedValue({});
  sharedTopics.updateMany.mockResolvedValue({});
  withTree({});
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

  it("writes nothing when the topic was not found", async () => {
    topics.findOne.mockResolvedValue(null);
    expect(await deleteTopic(A)).toEqual({ success: false, error: "Topic not found" });
    for (const write of [topics.updateMany, topics.deleteMany, notes.deleteMany, sharedTopics.updateMany]) {
      expect(write).not.toHaveBeenCalled();
    }
    expect(topics.find).not.toHaveBeenCalled();
    expect(mockAddKey).not.toHaveBeenCalled();
    expect(mockReindex).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("tombstones every CV topic in the subtree", async () => {
    topics.findOne.mockResolvedValue({ source: "cv", cvKey: "react" });
    withTree({ [A]: [{ _id: B }], [B]: [{ _id: C, source: "cv", cvKey: "sql" }] });
    expect(await deleteTopic(A)).toEqual({ success: true });
    expect(mockAddKey.mock.calls).toEqual([
      [UID, "react"],
      [UID, "sql"],
    ]);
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

describe("deleteTopic cascade", () => {
  beforeEach(() => {
    topics.findOne.mockResolvedValue({ title: "root" });
    withTree({ [A]: [{ _id: B }], [B]: [{ _id: C }], sibling: [{ _id: "507f1f77bcf86cd7994390d4" }] });
  });

  it("deletes the whole subtree and its dependents, scoped to the user", async () => {
    expect(await deleteTopic(A)).toEqual({ success: true });

    const gone = topics.deleteMany.mock.calls[0][0];
    expect(gone.userId.toString()).toBe(UID);
    expect(gone._id.$in.map(String)).toEqual([A, B, C]);

    for (const [filter] of topics.find.mock.calls) {
      expect(filter.userId.toString()).toBe(UID);
      const parents = filter.parentTopicId.$in;
      expect(others(parents)).toEqual(strings(parents));
    }

    const [linkFilter, linkUpdate] = topics.updateMany.mock.calls[0];
    expect(linkFilter.userId.toString()).toBe(UID);
    expect(linkFilter.linkedTopics.$in.map(String)).toEqual([A, B, C]);
    expect(linkUpdate.$pull.linkedTopics.$in.map(String)).toEqual([A, B, C]);

    const noteFilter = notes.deleteMany.mock.calls[0][0];
    expect(noteFilter.userId.toString()).toBe(UID);
    expect(strings(noteFilter.topicId.$in)).toEqual([A, B, C]);
    expect(others(noteFilter.topicId.$in)).toEqual([A, B, C]);

    const [shareFilter, shareUpdate] = sharedTopics.updateMany.mock.calls[0];
    expect(shareFilter.sharedBy.toString()).toBe(UID);
    expect(shareFilter.topicIds.$in.map(String)).toEqual([A, B, C]);
    expect(shareUpdate.$pull.topicIds.$in.map(String)).toEqual([A, B, C]);

    // dependents before the topics themselves
    const last = topics.deleteMany.mock.invocationCallOrder[0];
    for (const write of [topics.updateMany, notes.deleteMany, sharedTopics.updateMany]) {
      expect(write.mock.invocationCallOrder[0]).toBeLessThan(last);
    }
    expect(revalidatePath).toHaveBeenCalledTimes(1);
    expect(revalidatePath).toHaveBeenCalledWith("/topics");
    expect(mockReindex).toHaveBeenCalledTimes(1);
  });

  it("terminates on a parent cycle", async () => {
    withTree({ [A]: [{ _id: B }], [B]: [{ _id: A }] });
    expect(await deleteTopic(A)).toEqual({ success: true });
    expect(topics.deleteMany.mock.calls[0][0]._id.$in.map(String)).toEqual([A, B]);
    expect(topics.find).toHaveBeenCalledTimes(2);
  });

  it("keeps the topics when removing notes fails", async () => {
    notes.deleteMany.mockRejectedValue(new Error("mongo hiccup"));
    expect(await deleteTopic(A)).toEqual({ success: false, error: "Failed to delete topic" });
    expect(topics.deleteMany).not.toHaveBeenCalled();
    expect(mockReindex).not.toHaveBeenCalled();
  });
});
