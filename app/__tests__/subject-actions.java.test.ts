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
jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id?: string) {
      if (typeof id === "string" && !/^[0-9a-fA-F]{24}$/.test(id)) throw new Error("invalid ObjectId");
    }
    toString() {
      return String(this.id);
    }
  },
}));
jest.mock("bcryptjs", () => ({ __esModule: true, default: {} }));
const mockRevalidate = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => mockRevalidate(...a) }));
const mockSendTaskEmail = jest.fn();
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: (...a: unknown[]) => mockSendTaskEmail(...a),
  sendVerificationEmail: jest.fn(),
}));
const mockReindex = jest.fn();
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: (...a: unknown[]) => mockReindex(...a) }));
const mockAddKey = jest.fn();
jest.mock("@/lib/jobReady/stateStore", () => ({ addDismissedCvKey: (...a: unknown[]) => mockAddKey(...a) }));
import { logger } from "@/lib/logger";
import { createSubject, getSubjects, getSubject, updateSubject, deleteSubject } from "../actions";

const UID = "507f1f77bcf86cd799439011";
const SID = "507f1f77bcf86cd799439099";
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
const KEYS = ["JAVA_API_SUBJECTS", "JAVA_API_ENABLED", "JAVA_API_URL", "JAVA_API_SECRET"];
const on = () => Object.assign(process.env, { JAVA_API_SUBJECTS: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
const off = () => KEYS.forEach((k) => delete process.env[k]);
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

beforeEach(() => {
  jest.clearAllMocks();
  (global as any).fetch = fetchMock;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  coll.insertOne.mockResolvedValue({ insertedId: "m1" });
  coll.updateOne.mockResolvedValue({ matchedCount: 1 });
  coll.updateMany.mockResolvedValue({});
  coll.find.mockReturnValue({ sort: () => ({ toArray: async () => [] }) });
  coll.findOne.mockResolvedValue(null);
  coll.deleteOne.mockResolvedValue({ deletedCount: 1 });
  off();
});

describe("subjects area off", () => {
  it.each([undefined, "1", "false"])("never calls fetch and uses Mongo (switch=%s)", async (v) => {
    Object.assign(process.env, { JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
    if (v !== undefined) process.env.JAVA_API_SUBJECTS = v;
    expect(await createSubject(form({ title: "t" }))).toEqual({ success: true, id: "m1" });
    expect(await getSubjects()).toEqual([]);
    expect(await getSubject(SID)).toBeNull();
    expect(await updateSubject(SID, form({ title: "t" }))).toEqual({ success: true });
    expect(await deleteSubject(SID)).toEqual({ success: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("topics and tasks switches do not route subjects", async () => {
    Object.assign(process.env, { JAVA_API_TOPICS: "true", JAVA_API_TASKS: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
    await createSubject(form({ title: "t" }));
    expect(fetchMock).not.toHaveBeenCalled();
    delete process.env.JAVA_API_TOPICS;
    delete process.env.JAVA_API_TASKS;
  });

  it("area on with a bad secret uses Mongo and sends nothing", async () => {
    on();
    process.env.JAVA_API_SECRET = "short";
    expect(await createSubject(form({ title: "t" }))).toEqual({ success: true, id: "m1" });
    expect(await getSubjects()).toEqual([]);
    expect(await updateSubject(SID, form({ title: "t" }))).toEqual({ success: true });
    expect(await deleteSubject(SID)).toEqual({ success: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe("subjects area on", () => {
  beforeEach(on);

  it("create sends a bearer HS256 token for the session user and normalised values", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    expect(await createSubject(form({ title: " t ", description: "  ", color: "  " }))).toEqual({ success: true, id: "j1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://x.example/api/v1/subjects");
    expect(init.method).toBe("POST");
    const [h, p] = init.headers.Authorization.replace("Bearer ", "").split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString()).alg).toBe("HS256");
    expect(JSON.parse(Buffer.from(p, "base64url").toString()).sub).toBe(UID);
    expect(sentBody()).toEqual({ title: "t", description: "", color: "#6366f1" });
    expect(coll.insertOne).not.toHaveBeenCalled();
    expect(mockRevalidate).toHaveBeenCalledWith("/topics");
    expect(mockReindex).not.toHaveBeenCalled();
  });

  it("create keeps a given color and trims the description", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    await createSubject(form({ title: "t", description: " d ", color: " #fff " }));
    expect(sentBody()).toEqual({ title: "t", description: "d", color: "#fff" });
  });

  it("blank title never calls Java", async () => {
    expect(await createSubject(form({ title: "  " }))).toEqual({ success: false, error: "Title is required" });
    expect(await updateSubject(SID, form({ title: "" }))).toEqual({ success: false, error: "Title is required" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Java 400 Title is required maps to the same message", async () => {
    fetchMock.mockResolvedValue(resp(400, { error: "Title is required" }));
    expect(await createSubject(form({ title: "t" }))).toEqual({ success: false, error: "Title is required" });
    expect(await updateSubject(SID, form({ title: "t" }))).toEqual({ success: false, error: "Title is required" });
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it.each([
    ["5xx", () => fetchMock.mockResolvedValue(resp(503))],
    ["network", () => fetchMock.mockRejectedValue(new Error("net"))],
    ["401", () => fetchMock.mockResolvedValue(resp(401))],
    ["403", () => fetchMock.mockResolvedValue(resp(403))],
  ])("writes do not fall back on %s (one fetch each, Mongo untouched)", async (_n, arrange) => {
    arrange();
    expect(await createSubject(form({ title: "t" }))).toEqual({ success: false, error: "Failed to create subject" });
    expect(await updateSubject(SID, form({ title: "t" }))).toEqual({ success: false, error: "Failed to update subject" });
    expect(await deleteSubject(SID)).toEqual({ success: false, error: "Failed to delete subject" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(coll.insertOne).not.toHaveBeenCalled();
    expect(coll.updateOne).not.toHaveBeenCalled();
    expect(coll.updateMany).not.toHaveBeenCalled();
    expect(coll.deleteOne).not.toHaveBeenCalled();
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("getSubjects maps Dates, keeps source and applies defaults", async () => {
    fetchMock.mockResolvedValue(
      resp(200, [
        { _id: "a", title: "A", description: "", color: "", source: "cv", createdAt: "2024-01-01T00:00:00Z" },
        { _id: "b", title: "B" },
      ])
    );
    const r = await getSubjects();
    expect(r[0]).toEqual({ _id: "a", title: "A", description: "", color: "#6366f1", source: "cv", createdAt: new Date("2024-01-01T00:00:00Z") });
    expect("source" in r[1]).toBe(false);
    expect(fetchMock.mock.calls[0][0]).toBe("https://x.example/api/v1/subjects");
    expect(coll.find).not.toHaveBeenCalled();
  });

  it.each([
    ["500", () => fetchMock.mockResolvedValue(resp(500))],
    ["401", () => fetchMock.mockResolvedValue(resp(401))],
    ["403", () => fetchMock.mockResolvedValue(resp(403))],
    ["reject", () => fetchMock.mockRejectedValue(new Error("net"))],
    ["invalid json", () => fetchMock.mockResolvedValue(resp(200))],
  ])("reads fall back to Mongo on %s", async (_n, arrange) => {
    arrange();
    expect(await getSubjects()).toEqual([]);
    expect(coll.find).toHaveBeenCalled();
    await getSubject(SID);
    expect(coll.findOne).toHaveBeenCalled();
  });

  it("getSubject returns the subject, and null on 404/400 without Mongo", async () => {
    fetchMock.mockResolvedValueOnce(resp(200, { _id: SID, title: "T" }));
    expect(await getSubject(SID)).toMatchObject({ _id: SID, title: "T", color: "#6366f1" });
    fetchMock.mockResolvedValueOnce(resp(404, { error: "Subject not found" }));
    expect(await getSubject(SID)).toBeNull();
    fetchMock.mockResolvedValueOnce(resp(400, { error: "Invalid id" }));
    expect(await getSubject("bad")).toBeNull();
    expect(coll.findOne).not.toHaveBeenCalled();
  });

  it("update sends PUT with the normalised body; 404 maps to Subject not found", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await updateSubject(SID, form({ title: " t " }))).toEqual({ success: true });
    expect(fetchMock.mock.calls[0][1].method).toBe("PUT");
    expect(fetchMock.mock.calls[0][0]).toBe(`https://x.example/api/v1/subjects/${SID}`);
    expect(sentBody()).toEqual({ title: "t", description: "", color: "#6366f1" });
    expect(mockRevalidate).toHaveBeenCalledWith("/topics");
    fetchMock.mockResolvedValue(resp(404, { error: "Subject not found" }));
    expect(await updateSubject(SID, form({ title: "t" }))).toEqual({ success: false, error: "Subject not found" });
    fetchMock.mockResolvedValue(resp(400, { error: "Invalid id" }));
    expect(await updateSubject("bad", form({ title: "t" }))).toEqual({ success: false, error: "Failed to update subject" });
  });

  it("delete sends DELETE, revalidates /topics and never reindexes or deletes topics", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await deleteSubject(SID)).toEqual({ success: true });
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
    expect(mockRevalidate).toHaveBeenCalledWith("/topics");
    expect(mockReindex).not.toHaveBeenCalled();
    expect(coll.updateMany).not.toHaveBeenCalled();
  });

  it("delete maps 404 to Subject not found", async () => {
    fetchMock.mockResolvedValue(resp(404, { error: "Subject not found" }));
    expect(await deleteSubject(SID)).toEqual({ success: false, error: "Subject not found" });
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("quirk 10: a non-24-hex id takes the Mongo path with no fetch (unset first, then the invalid id fails generically)", async () => {
    expect(await deleteSubject("not-an-object-id")).toEqual({ success: false, error: "Failed to delete subject" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(coll.updateMany).toHaveBeenCalledWith(expect.objectContaining({ subjectId: "not-an-object-id" }), { $unset: { subjectId: "" } });
  });

  it("an uppercase-hex id still goes to Java", async () => {
    fetchMock.mockResolvedValue(resp(204));
    await deleteSubject(SID.toUpperCase());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("unauthenticated callers short-circuit before Java", async () => {
    mockAuth.mockResolvedValue(null);
    expect(await createSubject(form({ title: "t" }))).toEqual({ success: false, error: "Unauthorized" });
    expect(await getSubjects()).toEqual([]);
    expect(await getSubject(SID)).toBeNull();
    expect(await updateSubject(SID, form({ title: "t" }))).toEqual({ success: false, error: "Unauthorized" });
    expect(await deleteSubject(SID)).toEqual({ success: false, error: "Unauthorized" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
