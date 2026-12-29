/** @jest-environment node */
import { fakeMongo, hex, oid, OTHER, OWNER } from "../__testutils__/fakeDb";

const mockDb = fakeMongo();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));

import { loadAllData, loadInterview, loadLibrary, loadNote, loadTopic } from "@/lib/export/data";

beforeEach(() => mockDb.reset());

it("puts the session user in every collection filter", async () => {
  await loadAllData(OWNER);
  expect(mockDb.calls.length).toBeGreaterThanOrEqual(14);
  for (const { collection, filter } of mockDb.calls) {
    const values = JSON.stringify(filter);
    expect({ collection, scoped: values.includes(OWNER) }).toEqual({ collection, scoped: true });
  }
});

it("returns null for another user's or a malformed id", async () => {
  mockDb.data.notes = [{ _id: oid(hex(1)), userId: oid(OTHER), title: "secret" }];
  mockDb.data.topics = [{ _id: oid(hex(2)), userId: oid(OTHER), title: "secret" }];
  mockDb.data.interviewSessions = [{ _id: oid(hex(3)), userId: oid(OTHER), role: "secret" }];
  expect(await loadNote(OWNER, hex(1))).toBeNull();
  expect(await loadTopic(OWNER, hex(2))).toBeNull();
  expect(await loadInterview(OWNER, hex(3))).toBeNull();
  expect(await loadNote(OWNER, "nope")).toBeNull();
  expect(await loadTopic(OWNER, hex(99))).toBeNull();
});

it("throws when a read fails", async () => {
  mockDb.fail("notes");
  await expect(loadLibrary(OWNER)).rejects.toThrow("query failed");
});

it("passes an interview's verdict exclusion on only when it is stored", async () => {
  mockDb.data.interviewSessions = [
    { _id: oid(hex(1)), userId: oid(OWNER), role: "Dev", excludedFromVerdict: true },
    { _id: oid(hex(2)), userId: oid(OWNER), role: "Dev" },
  ];
  expect((await loadInterview(OWNER, hex(1)))?.excludedFromVerdict).toBe(true);
  expect(await loadInterview(OWNER, hex(2))).not.toHaveProperty("excludedFromVerdict");
});
