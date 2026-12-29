/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));

const coll = {
  insertOne: jest.fn(),
  find: jest.fn(),
  findOne: jest.fn(),
  updateOne: jest.fn(),
  updateMany: jest.fn(),
  deleteOne: jest.fn(),
};
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => coll }) }) },
}));
jest.mock("@/lib/db/indexes", () => ({ ensureAppIndexes: jest.fn() }));
jest.mock("mongodb", () => ({ ObjectId: class { constructor(public id?: string) {} toString() { return String(this.id); } } }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: {} }));
const mockRevalidate = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => mockRevalidate(...a) }));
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

import { createNote, updateNote } from "../actions";

const UID = "507f1f77bcf86cd799439011";
const NID = "507f1f77bcf86cd799439099";
const MAX = 1024 * 1024;
const TOO_LARGE = { success: false, error: "Note is too large" };
const atLimit = "a".repeat(MAX);
const over = "a".repeat(MAX + 1);
// Fewer than 1 Mi characters, more than 1 MiB of UTF-8.
const overInBytes = "é".repeat(MAX / 2 + 1);
const fetchMock = jest.fn();
const resp = (status: number, body?: unknown) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const form = (o: Record<string, string>) => {
  const f = new FormData();
  Object.entries(o).forEach(([k, v]) => f.set(k, v));
  return f;
};
const KEYS = ["JAVA_API_NOTES", "JAVA_API_URL", "JAVA_API_SECRET"];
const off = () => KEYS.forEach((k) => delete process.env[k]);
const on = () =>
  Object.assign(process.env, {
    JAVA_API_NOTES: "true",
    JAVA_API_URL: "https://x.example",
    JAVA_API_SECRET: "dummy-secret-dummy-secret-dummy-secret-0000",
  });

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  coll.insertOne.mockResolvedValue({ insertedId: "m1" });
  coll.updateOne.mockResolvedValue({ matchedCount: 1 });
  off();
});
afterAll(off);

const noSideEffects = () => {
  expect(coll.insertOne).not.toHaveBeenCalled();
  expect(coll.updateOne).not.toHaveBeenCalled();
  expect(mockRevalidate).not.toHaveBeenCalled();
  expect(mockReindex).not.toHaveBeenCalled();
};

describe("Mongo mode", () => {
  it.each(["title", "content", "summary", "transcription"])("createNote rejects an over-limit %s", async (field) => {
    expect(await createNote(form({ title: "t", [field]: over }))).toEqual(TOO_LARGE);
    noSideEffects();
  });

  it.each(["title", "content", "summary"])("updateNote rejects an over-limit %s", async (field) => {
    expect(await updateNote(NID, form({ title: "t", [field]: over }))).toEqual(TOO_LARGE);
    noSideEffects();
  });

  it("accepts exactly the limit", async () => {
    expect(await createNote(form({ title: "t", content: atLimit, transcription: atLimit }))).toEqual({ success: true, id: "m1" });
    expect(await updateNote(NID, form({ title: "t", content: atLimit }))).toEqual({ success: true });
  });

  it("counts bytes, not characters", async () => {
    expect(await createNote(form({ title: "t", content: overInBytes }))).toEqual(TOO_LARGE);
    expect(await updateNote(NID, form({ title: "t", summary: overInBytes }))).toEqual(TOO_LARGE);
    noSideEffects();
  });

  it("applies the limit after trimming", async () => {
    const padded = `  ${atLimit}\n\n`;
    expect(await createNote(form({ title: "t", content: padded }))).toEqual({ success: true, id: "m1" });
    expect(await updateNote(NID, form({ title: "t", content: padded }))).toEqual({ success: true });
  });

  it("reports a blank title first", async () => {
    const required = { success: false, error: "Title is required" };
    expect(await createNote(form({ title: " ", content: over }))).toEqual(required);
    expect(await updateNote(NID, form({ title: "", content: over }))).toEqual(required);
    noSideEffects();
  });
});

describe("Java mode", () => {
  beforeEach(on);

  it("rejects over-limit input without calling Java", async () => {
    expect(await createNote(form({ title: "t", transcription: over }))).toEqual(TOO_LARGE);
    expect(await updateNote(NID, form({ title: "t", content: over }))).toEqual(TOO_LARGE);
    expect(fetchMock).not.toHaveBeenCalled();
    noSideEffects();
  });

  it("maps Java's 400 Note is too large to the same message", async () => {
    fetchMock.mockResolvedValue(resp(400, { error: "Note is too large" }));
    expect(await createNote(form({ title: "t" }))).toEqual(TOO_LARGE);
    expect(await updateNote(NID, form({ title: "t" }))).toEqual(TOO_LARGE);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    noSideEffects();
  });
});
