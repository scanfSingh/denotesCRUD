/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const mockHeaders = jest.fn();
jest.mock("next/headers", () => ({ headers: () => mockHeaders() }));
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { findDeletingByEmail, isSessionUserActive, mayNotify } from "../marker";

const ACTIVE = "a".repeat(24);
const MARKED = "b".repeat(24);
let fake: ReturnType<typeof createFakeDb>;

beforeEach(() => {
  jest.resetAllMocks();
  fake = createFakeDb({
    users: [
      { _id: new ObjectId(ACTIVE), email: "active@example.com" },
      { _id: new ObjectId(MARKED), email: "Marked.One@example.com", deletingAt: new Date(0) },
    ],
  }, { strictIds: true });
  mockConnect.mockImplementation(async () => ({ db: () => fake.db }));
  mockHeaders.mockImplementation(async () => ({}));
});

it.each([
  ["active", ACTIVE, true],
  ["marked", MARKED, false],
  ["missing", "c".repeat(24), false],
])("%s account", async (_n, id, active) => {
  expect(await isSessionUserActive(id)).toBe(active);
});

it.each([undefined, null, "", "x", 5, {}, ACTIVE + "0"])("the id %p is signed out without a read", async (id) => {
  expect(await isSessionUserActive(id)).toBe(false);
  expect(fake.ops).toEqual([]);
});

it("reads once per request and again for the next request or another user", async () => {
  const request = {};
  mockHeaders.mockImplementation(async () => request);
  await Promise.all([isSessionUserActive(ACTIVE), isSessionUserActive(ACTIVE)]);
  await isSessionUserActive(ACTIVE);
  expect(fake.ops).toHaveLength(1);
  expect(await isSessionUserActive(MARKED)).toBe(false);
  mockHeaders.mockImplementation(async () => ({}));
  fake.data.users[0].deletingAt = new Date(0);
  expect(await isSessionUserActive(ACTIVE)).toBe(false);
  expect(fake.ops).toHaveLength(3);
});

it("reads without keeping the answer outside a request", async () => {
  mockHeaders.mockImplementation(() => { throw new Error("outside"); });
  expect(await isSessionUserActive(ACTIVE)).toBe(true);
  expect(await isSessionUserActive(ACTIVE)).toBe(true);
  expect(fake.ops).toHaveLength(2);
});

it("counts as active when the read fails, and logs no details", async () => {
  mockConnect.mockRejectedValue(new Error("down for active@example.com"));
  expect(await isSessionUserActive(MARKED)).toBe(true);
  expect(await mayNotify("marked.one@example.com")).toBe(true);
  expect(mockLogError).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(mockLogError.mock.calls)).not.toContain("down for");
});

it("counts as active when the database never answers", async () => {
  jest.useFakeTimers();
  try {
    mockConnect.mockReturnValue(new Promise(() => {}));
    const answer = isSessionUserActive(MARKED);
    await jest.advanceTimersByTimeAsync(3_000);
    expect(await answer).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});

it("finds a marked account in any letter case, as a whole address only", async () => {
  expect(String((await findDeletingByEmail(fake.db, " marked.ONE@example.com "))?._id)).toBe(MARKED);
  for (const other of ["active@example.com", "markedXone@example.com", "one@example.com", ".*", ""]) {
    expect(await findDeletingByEmail(fake.db, other)).toBeNull();
  }
  expect(await mayNotify("MARKED.one@example.com")).toBe(false);
  expect(await mayNotify("active@example.com")).toBe(true);
});
