/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));

const topics = { insertOne: jest.fn(), updateOne: jest.fn() };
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
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("@/lib/jobReady/stateStore", () => ({ addDismissedCvKey: jest.fn() }));

import { createTopic, updateTopic } from "../actions";
import { XSS_CORPUS } from "@/lib/security/__tests__/xssCorpus";
import { sanitizeHtml } from "@/lib/security/sanitizeHtml";

const UID = "507f1f77bcf86cd799439011";
const TID = "507f1f77bcf86cd799439099";

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: UID } });
  topics.insertOne.mockResolvedValue({ insertedId: "newid" });
  topics.updateOne.mockResolvedValue({ matchedCount: 1 });
});

const HOSTILE = '<p>Keep <strong>this</strong></p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">x</a>';

describe("createTopic write-time sanitising", () => {
  it("persists sanitised HTML and leaves other fields unchanged", async () => {
    const res = await createTopic(form({ title: "  My title ", description: HOSTILE, parentTopicId: "p1", subjectId: "s1" }));
    expect(res).toEqual({ success: true, id: "newid" });
    const doc = topics.insertOne.mock.calls[0][0];
    expect(doc.description).toContain("<p>Keep <strong>this</strong></p>");
    expect(doc.description).not.toMatch(/script|onerror|javascript:/i);
    expect(doc.title).toBe("My title");
    expect(doc.parentTopicId).toBe("p1");
    expect(doc.subjectId).toBe("s1");
    expect(doc.linkedTopics).toEqual([]);
  });

  it.each(XSS_CORPUS.map((p) => [p.name, p.html]))("stores corpus payload cleaned: %s", async (_n, html) => {
    await createTopic(form({ title: "t", description: html }));
    const stored = topics.insertOne.mock.calls[0][0].description as string;
    expect(stored).toBe(sanitizeHtml(html));
    expect(stored).not.toMatch(/<script|onerror=|onload=|javascript:/i);
  });

  it("keeps an empty description empty", async () => {
    await createTopic(form({ title: "t", description: "" }));
    expect(topics.insertOne.mock.calls[0][0].description).toBe("");
  });
});

describe("updateTopic write-time sanitising", () => {
  it("persists sanitised HTML and leaves the title untouched", async () => {
    const res = await updateTopic(TID, form({ title: "Renamed", description: HOSTILE, parentTopicId: "", subjectId: "" }));
    expect(res).toEqual({ success: true });
    const set = topics.updateOne.mock.calls[0][1].$set;
    expect(set.description).toContain("<p>Keep <strong>this</strong></p>");
    expect(set.description).not.toMatch(/script|onerror|javascript:/i);
    expect(set.title).toBe("Renamed");
    expect(set.parentTopicId).toBeNull();
    expect(set.subjectId).toBeNull();
  });

  it.each(XSS_CORPUS.map((p) => [p.name, p.html]))("stores corpus payload cleaned: %s", async (_n, html) => {
    await updateTopic(TID, form({ title: "t", description: html }));
    const stored = topics.updateOne.mock.calls[0][1].$set.description as string;
    expect(stored).toBe(sanitizeHtml(html));
  });

  it("scopes the update by the session user", async () => {
    await updateTopic(TID, form({ title: "t", description: "<p>x</p>" }));
    expect(topics.updateOne.mock.calls[0][0].userId.toString()).toBe(UID);
  });
});
