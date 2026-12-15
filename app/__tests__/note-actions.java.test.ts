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

import { createNote, getNotes, getNote, updateNote, deleteNote } from "../actions";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

const UID = "507f1f77bcf86cd799439011";
const NID = "507f1f77bcf86cd799439099";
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
const KEYS = ["JAVA_API_NOTES", "JAVA_API_TOPICS", "JAVA_API_URL", "JAVA_API_SECRET"];
const on = () => Object.assign(process.env, { JAVA_API_NOTES: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
const off = () => KEYS.forEach((k) => delete process.env[k]);
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

beforeEach(() => {
  jest.clearAllMocks();
  (global as any).fetch = fetchMock;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  coll.insertOne.mockResolvedValue({ insertedId: "m1" });
  coll.updateOne.mockResolvedValue({ matchedCount: 1 });
  coll.find.mockReturnValue({ sort: () => ({ toArray: async () => [] }) });
  coll.findOne.mockResolvedValue(null);
  coll.deleteOne.mockResolvedValue({ deletedCount: 1 });
  off();
});

describe("switch off", () => {
  it.each([undefined, "1", "false"])("never calls fetch and uses Mongo (switch=%s)", async (v) => {
    Object.assign(process.env, { JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
    if (v !== undefined) process.env.JAVA_API_NOTES = v;
    expect(await createNote(form({ title: "t" }))).toEqual({ success: true, id: "m1" });
    expect(await getNotes()).toEqual([]);
    expect(await getNote(NID)).toBeNull();
    expect(await updateNote(NID, form({ title: "t" }))).toEqual({ success: true });
    expect(await deleteNote(NID)).toEqual({ success: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(coll.insertOne).toHaveBeenCalled();
  });

  it("topics switch alone does not route notes", async () => {
    Object.assign(process.env, { JAVA_API_TOPICS: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
    await createNote(form({ title: "t" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blank title is rejected in Mongo mode", async () => {
    expect(await createNote(form({ title: " " }))).toEqual({ success: false, error: "Title is required" });
    expect(await updateNote(NID, form({ title: "" }))).toEqual({ success: false, error: "Title is required" });
  });
});

describe("switch on", () => {
  beforeEach(on);

  it("create sends bearer token, trimmed body and omits blank topicId; runs side effects", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    const r = await createNote(form({ title: " t ", content: " c ", transcription: " x ", topicId: "  " }));
    expect(r).toEqual({ success: true, id: "j1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://x.example/api/v1/notes");
    expect(init.method).toBe("POST");
    const payload = JSON.parse(Buffer.from(init.headers.Authorization.split(".")[1], "base64url").toString());
    expect(payload.sub).toBe(UID);
    expect(JSON.parse(Buffer.from(init.headers.Authorization.split(".")[0].replace("Bearer ", ""), "base64url").toString()).alg).toBe("HS256");
    expect(sentBody()).toEqual({ title: "t", content: "c", summary: "", transcription: "x" });
    expect(coll.insertOne).not.toHaveBeenCalled();
    expect(mockRevalidate).toHaveBeenCalledWith("/audio-notes");
    expect(mockReindex).toHaveBeenCalledWith(UID);
  });

  it("create sends trimmed topicId when given", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    await createNote(form({ title: "t", topicId: " tp " }));
    expect(sentBody().topicId).toBe("tp");
  });

  it("blank title does not call Java", async () => {
    expect(await createNote(form({ title: "  " }))).toEqual({ success: false, error: "Title is required" });
    expect(await updateNote(NID, form({ title: "" }))).toEqual({ success: false, error: "Title is required" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Java 400 Title is required maps to the same message", async () => {
    fetchMock.mockResolvedValue(resp(400, { error: "Title is required" }));
    expect(await createNote(form({ title: "t" }))).toEqual({ success: false, error: "Title is required" });
  });

  it.each([
    ["5xx", () => fetchMock.mockResolvedValue(resp(503))],
    ["network", () => fetchMock.mockRejectedValue(new Error("net"))],
    ["401", () => fetchMock.mockResolvedValue(resp(401))],
  ])("writes do not fall back on %s", async (_n, arrange) => {
    arrange();
    expect(await createNote(form({ title: "t" }))).toEqual({ success: false, error: "Failed to create note" });
    expect(await updateNote(NID, form({ title: "t" }))).toEqual({ success: false, error: "Failed to update note" });
    expect(await deleteNote(NID)).toEqual({ success: false, error: "Failed to delete note" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(coll.insertOne).not.toHaveBeenCalled();
    expect(coll.updateOne).not.toHaveBeenCalled();
    expect(coll.deleteOne).not.toHaveBeenCalled();
    expect(mockRevalidate).not.toHaveBeenCalled();
    expect(mockReindex).not.toHaveBeenCalled();
  });

  it("getNotes maps to Note with Dates and omits absent topicId", async () => {
    fetchMock.mockResolvedValue(resp(200, [{ _id: "a", title: "A", createdAt: "2024-01-01T00:00:00Z" }]));
    const r = await getNotes();
    expect(r[0].createdAt).toBeInstanceOf(Date);
    expect(r[0].content).toBe("");
    expect("topicId" in r[0]).toBe(false);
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
    expect(await getNotes()).toEqual([]);
    expect(coll.find).toHaveBeenCalled();
    await getNote(NID);
    expect(coll.findOne).toHaveBeenCalled();
  });

  it("reads fall back when config became invalid (NotSent)", async () => {
    process.env.JAVA_API_SECRET = "short";
    await getNotes();
    await getNote(NID);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(coll.find).toHaveBeenCalled();
    expect(coll.findOne).toHaveBeenCalled();
  });

  it("getNote returns the note, and null on 404/400 without Mongo", async () => {
    fetchMock.mockResolvedValueOnce(resp(200, { _id: NID, title: "T", topicId: "tp" }));
    expect(await getNote(NID)).toMatchObject({ _id: NID, title: "T", topicId: "tp" });
    fetchMock.mockResolvedValueOnce(resp(404, { error: "Note not found" }));
    expect(await getNote(NID)).toBeNull();
    fetchMock.mockResolvedValueOnce(resp(400, { error: "Invalid id" }));
    expect(await getNote("bad")).toBeNull();
    expect(coll.findOne).not.toHaveBeenCalled();
  });

  it("update sends no transcription and null topicId when blank; side effects run", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await updateNote(NID, form({ title: " t ", transcription: "zzz", topicId: "" }))).toEqual({ success: true });
    expect(fetchMock.mock.calls[0][1].method).toBe("PUT");
    expect(fetchMock.mock.calls[0][0]).toBe(`https://x.example/api/v1/notes/${NID}`);
    expect(sentBody()).toEqual({ title: "t", content: "", summary: "", topicId: null });
    expect(mockRevalidate).toHaveBeenCalledWith("/audio-notes");
    expect(mockReindex).toHaveBeenCalledWith(UID);
  });

  it("update/delete map 404 to Note not found, 400 to generic failure", async () => {
    fetchMock.mockResolvedValue(resp(404, { error: "Note not found" }));
    expect(await updateNote(NID, form({ title: "t" }))).toEqual({ success: false, error: "Note not found" });
    expect(await deleteNote(NID)).toEqual({ success: false, error: "Note not found" });
    fetchMock.mockResolvedValue(resp(400, { error: "Invalid id" }));
    expect(await updateNote("bad", form({ title: "t" }))).toEqual({ success: false, error: "Failed to update note" });
    expect(await deleteNote("bad")).toEqual({ success: false, error: "Failed to delete note" });
    expect(mockReindex).not.toHaveBeenCalled();
  });

  it("delete succeeds on a 204 with no body and runs side effects", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await deleteNote(NID)).toEqual({ success: true });
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
    expect(coll.deleteOne).not.toHaveBeenCalled();
    expect(mockRevalidate).toHaveBeenCalledWith("/audio-notes");
    expect(mockReindex).toHaveBeenCalledWith(UID);
  });

  it("writes use Mongo when config becomes invalid (nothing sent)", async () => {
    process.env.JAVA_API_SECRET = "short";
    expect(await createNote(form({ title: "t" }))).toEqual({ success: true, id: "m1" });
    expect(await updateNote(NID, form({ title: "t" }))).toEqual({ success: true });
    expect(await deleteNote(NID)).toEqual({ success: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("unauthenticated callers short-circuit before Java", async () => {
    mockAuth.mockResolvedValue(null);
    expect(await createNote(form({ title: "t" }))).toEqual({ success: false, error: "Unauthorized" });
    expect(await getNotes()).toEqual([]);
    expect(await getNote(NID)).toBeNull();
    expect(await updateNote(NID, form({ title: "t" }))).toEqual({ success: false, error: "Unauthorized" });
    expect(await deleteNote(NID)).toEqual({ success: false, error: "Unauthorized" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("docs and boundaries", () => {
  const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");
  it("documents JAVA_API_NOTES by name only", () => {
    ["FEATURE_FLAGS.md", "QUICK_START.md", ".claude/skills/denotes-project/SKILL.md"].forEach((f) =>
      expect(read(f)).toContain("JAVA_API_NOTES")
    );
    expect(read("lib/featureFlags.ts")).not.toContain("JAVA_API");
    expect(read("FEATURE_FLAGS.md")).not.toContain("NEXT_PUBLIC_JAVA");
  });

  it("no UI file imports lib/javaApi", () => {
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? (n === "__tests__" ? [] : walk(p)) : [p];
      });
    const files = [...walk(join(process.cwd(), "app/components")), join(process.cwd(), "app/audio-notes/page.tsx")];
    files.filter((f) => /\.tsx?$/.test(f)).forEach((f) => expect(readFileSync(f, "utf8")).not.toContain("lib/javaApi"));
  });
});
