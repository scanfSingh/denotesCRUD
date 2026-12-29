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
