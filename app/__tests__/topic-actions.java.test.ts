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
  deleteMany: jest.fn(),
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

import { createTopic, getTopics, getTopic, updateTopic, deleteTopic } from "../actions";

const UID = "507f1f77bcf86cd799439011";
const TID = "507f1f77bcf86cd799439099";
const SECRET = "dummy-secret-dummy-secret-dummy-secret-0000";
const fetchMock = jest.fn();
const resp = (status: number, body?: unknown) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => {
    if (body === undefined) throw new Error("none");
    return body;
  },
});
const form = (o: Record<string, string>) => {
  const f = new FormData();
  Object.entries(o).forEach(([k, v]) => f.set(k, v));
  return f;
};
const on = () => Object.assign(process.env, { JAVA_API_TOPICS: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
const off = () => ["JAVA_API_TOPICS", "JAVA_API_URL", "JAVA_API_SECRET"].forEach((k) => delete process.env[k]);
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

beforeEach(() => {
  jest.clearAllMocks();
  (global as any).fetch = fetchMock;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  coll.insertOne.mockResolvedValue({ insertedId: "m1" });
  coll.updateOne.mockResolvedValue({ matchedCount: 1 });
  coll.find.mockReturnValue({ sort: () => ({ toArray: async () => [] }) });
  coll.findOne.mockResolvedValue(null);
  coll.updateMany.mockResolvedValue({});
  coll.deleteOne.mockResolvedValue({ deletedCount: 1 });
  coll.deleteMany.mockResolvedValue({ deletedCount: 1 });
  mockAddKey.mockResolvedValue(true);
  off();
});

describe("switch off", () => {
  it("never calls fetch and uses Mongo for all five actions", async () => {
    expect(await createTopic(form({ title: "t" }))).toEqual({ success: true, id: "m1" });
    expect(await getTopics()).toEqual([]);
    expect(await getTopic(TID)).toBeNull();
    expect(await updateTopic(TID, form({ title: "t" }))).toEqual({ success: true });
    coll.findOne.mockResolvedValue({ title: "t" });
    coll.find.mockReturnValue({ toArray: async () => [] });
    expect(await deleteTopic(TID)).toEqual({ success: true });
    expect(coll.deleteMany).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(coll.insertOne).toHaveBeenCalled();
  });
});

describe("switch on", () => {
  beforeEach(on);

  it("create routes to Java with sanitized description and runs side effects", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    const r = await createTopic(form({ title: " t ", description: "<script>x</script><p>ok</p>", parentTopicId: "" }));
    expect(r).toEqual({ success: true, id: "j1" });
    const body = sentBody();
    expect(body.description).not.toContain("<script");
    expect(body.parentTopicId).toBe("");
    expect("subjectId" in body).toBe(false);
    expect(coll.insertOne).not.toHaveBeenCalled();
    expect(mockRevalidate).toHaveBeenCalledWith("/topics");
    expect(mockReindex).toHaveBeenCalledWith(UID);
  });

  it("create with blank title does not call Java", async () => {
    expect(await createTopic(form({ title: "  " }))).toEqual({ success: false, error: "Title is required" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("create failure (5xx) gives generic error, no Mongo write, one fetch", async () => {
    fetchMock.mockResolvedValue(resp(503));
    expect(await createTopic(form({ title: "t" }))).toEqual({ success: false, error: "Failed to create topic" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(coll.insertOne).not.toHaveBeenCalled();
    expect(mockReindex).not.toHaveBeenCalled();
  });

  it("create timeout/network error: no fallback", async () => {
    fetchMock.mockRejectedValue(new Error("net"));
    expect(await createTopic(form({ title: "t" }))).toEqual({ success: false, error: "Failed to create topic" });
    expect(coll.insertOne).not.toHaveBeenCalled();
  });

  it("getTopics maps to Topic with Dates", async () => {
    fetchMock.mockResolvedValue(resp(200, [{ _id: "a", title: "A", createdAt: "2024-01-01T00:00:00Z" }]));
    const r = await getTopics();
    expect(r[0].createdAt).toBeInstanceOf(Date);
    expect("parentTopicId" in r[0]).toBe(false);
    expect(coll.find).not.toHaveBeenCalled();
  });

  it("getTopics and getTopic fall back to Mongo on failure", async () => {
    fetchMock.mockResolvedValue(resp(503));
    expect(await getTopics()).toEqual([]);
    expect(coll.find).toHaveBeenCalled();
    fetchMock.mockRejectedValue(new Error("net"));
    await getTopic(TID);
    expect(coll.findOne).toHaveBeenCalled();
  });

  it("getTopic returns null on 404 without falling back", async () => {
    fetchMock.mockResolvedValue(resp(404, { error: "Topic not found" }));
    expect(await getTopic(TID)).toBeNull();
    expect(coll.findOne).not.toHaveBeenCalled();
  });

  it("update: omitted vs cleared fields; the own id is sent for Java to judge", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await updateTopic(TID, form({ title: "t", subjectId: "" }))).toEqual({ success: true });
    const b = sentBody();
    expect(b.subjectId).toBe("");
    expect("parentTopicId" in b).toBe(false);
    fetchMock.mockClear();
    await updateTopic(TID, form({ title: "t", parentTopicId: TID }));
    expect(sentBody().parentTopicId).toBe(TID);
    expect(mockReindex).toHaveBeenCalledWith(UID);
  });

  it("update maps 404 and no fallback on 5xx", async () => {
    fetchMock.mockResolvedValueOnce(resp(404, { error: "Topic not found" }));
    expect(await updateTopic(TID, form({ title: "t" }))).toEqual({ success: false, error: "Topic not found" });
    fetchMock.mockResolvedValueOnce(resp(500));
    expect(await updateTopic(TID, form({ title: "t" }))).toEqual({ success: false, error: "Failed to update topic" });
    expect(coll.updateOne).not.toHaveBeenCalled();
  });

  it("delete tombstones from the response cvKey", async () => {
    fetchMock.mockResolvedValue(resp(200, { source: "cv", cvKey: "react" }));
    expect(await deleteTopic(TID)).toEqual({ success: true });
    expect(mockAddKey).toHaveBeenCalledWith(UID, "react");
    expect(coll.deleteMany).not.toHaveBeenCalled();
    expect(mockRevalidate).toHaveBeenCalledWith("/topics");
    expect(mockReindex).toHaveBeenCalledWith(UID);
  });

  it("delete tombstones every key in cvKeys once", async () => {
    fetchMock.mockResolvedValue(resp(200, { source: "cv", cvKey: "react", cvKeys: ["react", "sql"] }));
    expect(await deleteTopic(TID)).toEqual({ success: true });
    expect(mockAddKey.mock.calls).toEqual([
      [UID, "react"],
      [UID, "sql"],
    ]);
    expect(mockRevalidate).toHaveBeenCalledTimes(1);
    expect(mockReindex).toHaveBeenCalledTimes(1);
  });

  it("delete: no tombstone for plain topic, 404 mapped, 5xx generic without Mongo", async () => {
    fetchMock.mockResolvedValueOnce(resp(200, {}));
    await deleteTopic(TID);
    expect(mockAddKey).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(resp(404, { error: "Topic not found" }));
    expect(await deleteTopic(TID)).toEqual({ success: false, error: "Topic not found" });
    fetchMock.mockResolvedValueOnce(resp(502));
    expect(await deleteTopic(TID)).toEqual({ success: false, error: "Failed to delete topic" });
    expect(coll.deleteMany).not.toHaveBeenCalled();
  });

  it("falls back to Mongo for writes when config becomes invalid (nothing sent)", async () => {
    process.env.JAVA_API_SECRET = "short";
    expect(await createTopic(form({ title: "t" }))).toEqual({ success: true, id: "m1" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
