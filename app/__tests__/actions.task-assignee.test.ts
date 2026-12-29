/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));

const tasks = { insertOne: jest.fn(), findOne: jest.fn(), updateOne: jest.fn() };
const users = { findOne: jest.fn() };
const friendRequests = { findOne: jest.fn() };
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({
      db: () => ({ collection: (n: string) => ({ tasks, users, friendRequests })[n as "tasks"] }),
    }),
  },
}));
jest.mock("@/lib/db/indexes", () => ({ ensureAppIndexes: jest.fn() }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: {} }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
const mockSendTaskEmail = jest.fn();
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: (...a: unknown[]) => mockSendTaskEmail(...a),
  sendVerificationEmail: jest.fn(),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("@/lib/jobReady/stateStore", () => ({ addDismissedCvKey: jest.fn() }));

import { ObjectId } from "mongodb";
import { createTask, updateTask } from "../actions";

// Hex letters in every id so that upper-casing changes them.
const UID = "507f1f77bcf86cd7994390aa";
const PAL = "507f1f77bcf86cd7994390bb";
const OTHER = "507f1f77bcf86cd7994390cc";
const TID = "507f1f77bcf86cd7994390dd";

const spellings = (id: string) => [id, id.toUpperCase(), ` \u00a0${id.toUpperCase()}\u00a0 `];
const form = (assignedTo: string) => {
  const f = new FormData();
  f.set("title", " T ");
  f.set("description", " D ");
  f.set("assignedTo", assignedTo);
  return f;
};
const stored = (assignedTo?: unknown) =>
  tasks.findOne.mockResolvedValue({ _id: new ObjectId(TID), createdBy: new ObjectId(UID), assignedTo });
const inserted = () => tasks.insertOne.mock.calls[0][0];
const updated = () => tasks.updateOne.mock.calls[0][1];
const expectStoredId = (value: unknown, id: string) => {
  expect(value).toBeInstanceOf(ObjectId);
  expect(String(value)).toBe(id);
};

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.JAVA_API_TASKS;
  delete process.env.JAVA_API_ENABLED;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  mockSendTaskEmail.mockResolvedValue(undefined);
  tasks.insertOne.mockResolvedValue({ insertedId: "m1" });
  tasks.updateOne.mockResolvedValue({ matchedCount: 1 });
  friendRequests.findOne.mockResolvedValue({ status: "accepted" });
  users.findOne.mockImplementation(async ({ _id }: { _id: ObjectId }) =>
    String(_id) === UID ? { name: "Me", email: "me@x.org" } : { name: "Pal", email: "pal@x.org" }
  );
});

describe("unchanged assignee", () => {
  it.each(spellings(PAL))("sends no email for %j", async (sent) => {
    stored(new ObjectId(PAL));
    expect(await updateTask(TID, form(sent))).toEqual({ success: true });
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
    expectStoredId(updated().$set.assignedTo, PAL);
  });

  it.each([PAL, PAL.toUpperCase()])("sends no email when stored as the string %s", async (value) => {
    stored(value);
    for (const sent of spellings(PAL)) expect(await updateTask(TID, form(sent))).toEqual({ success: true });
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
    expectStoredId(updated().$set.assignedTo, PAL);
  });
});

describe("assigning yourself", () => {
  it.each(spellings(UID))("sends no email on create or update for %j", async (sent) => {
    expect(await createTask(form(sent))).toEqual({ success: true, id: "m1" });
    stored(undefined);
    expect(await updateTask(TID, form(sent))).toEqual({ success: true });
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
    expectStoredId(inserted().assignedTo, UID);
    expectStoredId(updated().$set.assignedTo, UID);
  });
});

describe("new assignee", () => {
  const sentEmail = ["pal@x.org", "Pal", "Me", "T", "D"];

  it.each(spellings(PAL))("sends one email on create for %j", async (sent) => {
    expect(await createTask(form(sent))).toEqual({ success: true, id: "m1" });
    expect(mockSendTaskEmail.mock.calls).toEqual([sentEmail]);
    expectStoredId(inserted().assignedTo, PAL);
  });

  it.each(spellings(PAL))("sends one email on first assignment and on reassignment for %j", async (sent) => {
    for (const before of [undefined, new ObjectId(OTHER)]) {
      mockSendTaskEmail.mockClear();
      tasks.updateOne.mockClear();
      stored(before);
      expect(await updateTask(TID, form(sent))).toEqual({ success: true });
      expect(mockSendTaskEmail.mock.calls).toEqual([sentEmail]);
      expectStoredId(updated().$set.assignedTo, PAL);
    }
  });
});

describe("blank and malformed assignee", () => {
  it("treats a whitespace-only value as unassigned", async () => {
    stored(new ObjectId(PAL));
    expect(await updateTask(TID, form(" \u00a0 "))).toEqual({ success: true });
    expect(updated().$unset).toMatchObject({ assignedTo: "", assignedToName: "" });
    expect(await createTask(form("  "))).toEqual({ success: true, id: "m1" });
    expect(inserted()).not.toHaveProperty("assignedTo");
    expect(friendRequests.findOne).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("fails on a malformed id with the existing errors", async () => {
    stored(undefined);
    expect(await createTask(form("nope"))).toEqual({ success: false, error: "Failed to create task" });
    expect(await updateTask(TID, form("nope"))).toEqual({ success: false, error: "Failed to update task" });
    expect(tasks.insertOne).not.toHaveBeenCalled();
    expect(tasks.updateOne).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });
});

// The caller is the assignee and somebody else created the task. No friendship exists with yourself.
const assignedToMe = (assignedTo: unknown = new ObjectId(UID)) =>
  tasks.findOne.mockResolvedValue({ _id: new ObjectId(TID), createdBy: new ObjectId(PAL), userId: new ObjectId(PAL), assignedTo, assignedToName: "Me" });

describe("assignee who did not create the task", () => {
  beforeEach(() => friendRequests.findOne.mockResolvedValue(null));

  it.each(spellings(UID))("saves content with own id %j, without a friend check or email", async (sent) => {
    assignedToMe();
    const f = form(sent);
    f.set("completed", "true");
    f.set("deadline", "2025-03-04T05:06:07Z");
    expect(await updateTask(TID, f)).toEqual({ success: true });
    expect(updated().$set).toEqual({
      title: "T",
      description: "D",
      completed: true,
      deadline: new Date("2025-03-04T05:06:07Z"),
      updatedAt: expect.any(Date),
    });
    expect(updated()).not.toHaveProperty("$unset");
    expect(tasks.updateOne.mock.calls[0][0]).toEqual({ _id: new ObjectId(TID), assignedTo: new ObjectId(UID) });
    expect(friendRequests.findOne).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("removes the deadline only, and filters on the assignment as stored", async () => {
    assignedToMe(UID);
    expect(await updateTask(TID, form(UID))).toEqual({ success: true });
    expect(updated().$unset).toEqual({ deadline: "" });
    expect(updated().$set).not.toHaveProperty("assignedTo");
    expect(updated().$set).not.toHaveProperty("assignedToName");
    expect(tasks.updateOne.mock.calls[0][0]).toEqual({ _id: new ObjectId(TID), assignedTo: UID });
  });

  it("reports Task not found when the assignment moved before the write", async () => {
    assignedToMe();
    tasks.updateOne.mockResolvedValue({ matchedCount: 0 });
    expect(await updateTask(TID, form(UID))).toEqual({ success: false, error: "Task not found" });
  });

  it.each([PAL, OTHER, "", "  ", "nope"])("cannot change the assignee to %j", async (sent) => {
    assignedToMe();
    friendRequests.findOne.mockResolvedValue({ status: "accepted" });
    expect(await updateTask(TID, form(sent))).toEqual({ success: false, error: "Only the task creator can change the assignee" });
    expect(tasks.updateOne).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("still refuses a user who is neither creator nor assignee", async () => {
    assignedToMe(new ObjectId(OTHER));
    expect(await updateTask(TID, form(OTHER))).toEqual({ success: false, error: "You don't have permission to update this task" });
    expect(tasks.updateOne).not.toHaveBeenCalled();
  });
});

describe("creator keeping an assignee who is no longer a friend", () => {
  beforeEach(() => friendRequests.findOne.mockResolvedValue(null));

  it("keeps the assignment and sends no email", async () => {
    stored(new ObjectId(PAL));
    expect(await updateTask(TID, form(PAL))).toEqual({ success: true });
    expectStoredId(updated().$set.assignedTo, PAL);
    expect(updated().$set.assignedToName).toBe("Pal");
    expect(friendRequests.findOne).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("keeps the id and stored name when the user record is gone", async () => {
    stored(new ObjectId(PAL));
    users.findOne.mockResolvedValue(null);
    expect(await updateTask(TID, form(PAL))).toEqual({ success: true });
    expectStoredId(updated().$set.assignedTo, PAL);
    expect(updated().$set).not.toHaveProperty("assignedToName");
    expect(updated().$unset).not.toHaveProperty("assignedTo");
    expect(updated().$unset).not.toHaveProperty("assignedToName");
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("still needs a friendship for a new assignee, and can unassign", async () => {
    stored(new ObjectId(PAL));
    expect(await updateTask(TID, form(OTHER))).toEqual({ success: false, error: "You can only assign tasks to your friends" });
    expect(tasks.updateOne).not.toHaveBeenCalled();
    expect(await updateTask(TID, form(""))).toEqual({ success: true });
    expect(updated().$unset).toMatchObject({ assignedTo: "", assignedToName: "" });
  });
});
