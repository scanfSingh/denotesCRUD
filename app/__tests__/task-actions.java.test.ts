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
import { logger, logError } from "@/lib/logger";
import { createTask, getTasks, updateTask, deleteTask, toggleTask } from "../actions";

const UID = "507f1f77bcf86cd799439011";
const TID = "507f1f77bcf86cd799439099";
const FRIEND = "507f1f77bcf86cd799439022";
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
const KEYS = ["JAVA_API_TASKS", "JAVA_API_ENABLED", "JAVA_API_URL", "JAVA_API_SECRET"];
const on = () => Object.assign(process.env, { JAVA_API_TASKS: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
const off = () => KEYS.forEach((k) => delete process.env[k]);
const sentBody = (i = 0) => JSON.parse(fetchMock.mock.calls[i][1].body);
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  jest.clearAllMocks();
  (global as any).fetch = fetchMock;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  mockSendTaskEmail.mockResolvedValue(undefined);
  coll.insertOne.mockResolvedValue({ insertedId: "m1" });
  coll.updateOne.mockResolvedValue({ matchedCount: 1 });
  coll.find.mockReturnValue({ sort: () => ({ toArray: async () => [] }) });
  coll.findOne.mockResolvedValue(null);
  coll.deleteOne.mockResolvedValue({ deletedCount: 1 });
  off();
});

describe("tasks area off", () => {
  it.each([undefined, "1", "false"])("never calls fetch and uses Mongo (switch=%s)", async (v) => {
    Object.assign(process.env, { JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
    if (v !== undefined) process.env.JAVA_API_TASKS = v;
    expect(await createTask(form({ title: "t" }))).toEqual({ success: true, id: "m1" });
    expect(await getTasks()).toEqual([]);
    expect(await updateTask(TID, form({ title: "t" }))).toEqual({ success: false, error: "Task not found" });
    expect(await deleteTask(TID)).toEqual({ success: false, error: "Task not found" });
    expect(await toggleTask(TID, false)).toEqual({ success: false, error: "Task not found" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(coll.insertOne).toHaveBeenCalled();
  });

  it("area on with an invalid URL uses Mongo and warns", async () => {
    on();
    process.env.JAVA_API_URL = "not a url";
    expect(await createTask(form({ title: "t" }))).toEqual({ success: true, id: "m1" });
    expect(await getTasks()).toEqual([]);
    expect(await toggleTask(TID, true)).toEqual({ success: false, error: "Task not found" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe("getTasks isCreator in Mongo mode", () => {
  it("is true for the creator, including a legacy task with only userId", async () => {
    const doc = (over: object) => ({ _id: "x", title: "A", completed: false, createdByName: "N", ...over });
    coll.find.mockReturnValue({
      sort: () => ({ toArray: async () => [doc({ createdBy: UID }), doc({ userId: UID }), doc({ createdBy: FRIEND })] }),
    });
    expect((await getTasks()).map((t) => t.isCreator)).toEqual([true, true, false]);
  });
});

describe("tasks area on", () => {
  beforeEach(on);

  it("create sends a bearer HS256 token for the session user and the normalised body", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    expect(await createTask(form({ title: " t ", description: "  ", assignedTo: "", deadline: "  " }))).toEqual({ success: true, id: "j1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://x.example/api/v1/tasks");
    expect(init.method).toBe("POST");
    const [h, p] = init.headers.Authorization.replace("Bearer ", "").split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString()).alg).toBe("HS256");
    expect(JSON.parse(Buffer.from(p, "base64url").toString()).sub).toBe(UID);
    expect(sentBody()).toEqual({ title: "t", description: "" });
    expect(coll.insertOne).not.toHaveBeenCalled();
    expect(mockRevalidate).toHaveBeenCalledWith("/crud");
    expect(mockReindex).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("sends the normalised assignee id on create and update, and omits it when blank", async () => {
    const id = "507f1f77bcf86cd7994390ab";
    const padded = ` \u00a0${id.toUpperCase()} `;
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    await createTask(form({ title: "t", assignedTo: padded }));
    expect(sentBody().assignedTo).toBe(id);
    await createTask(form({ title: "t", assignedTo: " \u00a0 " }));
    expect(sentBody(1)).not.toHaveProperty("assignedTo");
    fetchMock.mockResolvedValue(resp(200, {}));
    await updateTask(TID, form({ title: "t", assignedTo: padded }));
    expect(sentBody(2).assignedTo).toBe(id);
    await updateTask(TID, form({ title: "t", assignedTo: "  " }));
    expect(sentBody(3)).not.toHaveProperty("assignedTo");
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("sends the assignee id and the deadline as epoch ms", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    await createTask(form({ title: "t", assignedTo: FRIEND, deadline: "2025-03-04T05:06:07Z" }));
    expect(sentBody()).toEqual({ title: "t", description: "", assignedTo: FRIEND, deadlineMs: Date.parse("2025-03-04T05:06:07Z") });
  });

  it("quirk 1: an unparsable deadline sends deadlineMs 0 (what BSON stores for Invalid Date)", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    await createTask(form({ title: "t", deadline: "garbage" }));
    expect(sentBody().deadlineMs).toBe(0);
  });

  it("blank title never calls Java and wins over the friend check", async () => {
    expect(await createTask(form({ title: "  ", assignedTo: FRIEND }))).toEqual({ success: false, error: "Title is required" });
    expect(await updateTask(TID, form({ title: "" }))).toEqual({ success: false, error: "Title is required" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps Java 400 title and 422 friend errors on create and update", async () => {
    fetchMock.mockResolvedValue(resp(400, { error: "Title is required" }));
    expect(await createTask(form({ title: "t" }))).toEqual({ success: false, error: "Title is required" });
    expect(await updateTask(TID, form({ title: "t" }))).toEqual({ success: false, error: "Title is required" });
    fetchMock.mockResolvedValue(resp(422, { error: "whatever Java says" }));
    const friends = { success: false, error: "You can only assign tasks to your friends" };
    expect(await createTask(form({ title: "t", assignedTo: FRIEND }))).toEqual(friends);
    expect(await updateTask(TID, form({ title: "t", assignedTo: FRIEND }))).toEqual(friends);
    expect(mockRevalidate).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("maps the Java creator-only 422 on update", async () => {
    const error = "Only the task creator can change the assignee";
    fetchMock.mockResolvedValue(resp(422, { error }));
    expect(await updateTask(TID, form({ title: "t", assignedTo: FRIEND }))).toEqual({ success: false, error });
    expect(mockRevalidate).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("getTasks sets isCreator from createdBy", async () => {
    fetchMock.mockResolvedValue(
      resp(200, [
        { _id: "a", title: "A", completed: false, createdBy: UID },
        { _id: "b", title: "B", completed: false, createdBy: FRIEND, assignedTo: UID },
      ])
    );
    expect((await getTasks()).map((t) => t.isCreator)).toEqual([true, false]);
  });

  it("create sends the assignment email from notify, fire-and-forget, with trimmed text", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1", notify: { to: "pal@x.org", toName: "Pal", fromName: "Me" } }));
    await createTask(form({ title: " T ", description: " D ", assignedTo: FRIEND }));
    expect(mockSendTaskEmail).toHaveBeenCalledWith("pal@x.org", "Pal", "Me", "T", "D");
  });

  it("email description is undefined when the form had none, and a rejected email is logged not thrown", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1", notify: { to: "pal@x.org", toName: "Pal", fromName: "Me" } }));
    mockSendTaskEmail.mockRejectedValue(new Error("smtp"));
    expect(await createTask(form({ title: "T", assignedTo: FRIEND }))).toEqual({ success: true, id: "j1" });
    await flush();
    expect(mockSendTaskEmail).toHaveBeenCalledWith("pal@x.org", "Pal", "Me", "T", undefined);
    expect(logError).toHaveBeenCalledWith("action/createTask", expect.any(Error), expect.objectContaining({ operation: "sendEmail" }));
  });

  it("update sends completed from the form (quirk 2: absent means false) and emails on notify", async () => {
    fetchMock.mockResolvedValue(resp(200, { notify: { to: "pal@x.org", toName: "Pal", fromName: "Someone" } }));
    expect(await updateTask(TID, form({ title: " t " }))).toEqual({ success: true });
    expect(fetchMock.mock.calls[0][1].method).toBe("PUT");
    expect(fetchMock.mock.calls[0][0]).toBe(`https://x.example/api/v1/tasks/${TID}`);
    expect(sentBody()).toEqual({ title: "t", description: "", completed: false });
    expect(mockSendTaskEmail).toHaveBeenCalledWith("pal@x.org", "Pal", "Someone", "t", undefined);
    expect(mockRevalidate).toHaveBeenCalledWith("/crud");
    fetchMock.mockResolvedValue(resp(200, {}));
    await updateTask(TID, form({ title: "t", completed: "true" }));
    expect(sentBody(1).completed).toBe(true);
    expect(mockSendTaskEmail).toHaveBeenCalledTimes(1);
  });

  it("update/delete/toggle map 404 and 409 to the existing messages (assignee cannot delete)", async () => {
    fetchMock.mockResolvedValue(resp(404, { error: "Task not found" }));
    expect(await updateTask(TID, form({ title: "t" }))).toEqual({ success: false, error: "Task not found" });
    expect(await deleteTask(TID)).toEqual({ success: false, error: "Task not found" });
    expect(await toggleTask(TID, false)).toEqual({ success: false, error: "Task not found" });
    fetchMock.mockResolvedValue(resp(409, { error: "x" }));
    expect(await updateTask(TID, form({ title: "t" }))).toEqual({ success: false, error: "You don't have permission to update this task" });
    expect(await deleteTask(TID)).toEqual({ success: false, error: "You don't have permission to delete this task" });
    expect(await toggleTask(TID, false)).toEqual({ success: false, error: "You don't have permission to toggle this task" });
    expect(mockRevalidate).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("quirk 5: toggle sends the negation of the argument", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await toggleTask(TID, false)).toEqual({ success: true });
    expect(fetchMock.mock.calls[0][1].method).toBe("PUT");
    expect(fetchMock.mock.calls[0][0]).toBe(`https://x.example/api/v1/tasks/${TID}/completed`);
    expect(sentBody()).toEqual({ completed: true });
    await toggleTask(TID, true);
    expect(sentBody(1)).toEqual({ completed: false });
    expect(mockRevalidate).toHaveBeenCalledWith("/crud");
  });

  it("delete sends DELETE and revalidates /crud", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await deleteTask(TID)).toEqual({ success: true });
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
    expect(mockRevalidate).toHaveBeenCalledWith("/crud");
    expect(coll.deleteOne).not.toHaveBeenCalled();
  });

  it("a 400 Invalid id gives the generic failure (same as the thrown ObjectId in Mongo mode)", async () => {
    fetchMock.mockResolvedValue(resp(400, { error: "Invalid id" }));
    expect(await updateTask("bad", form({ title: "t" }))).toEqual({ success: false, error: "Failed to update task" });
    expect(await deleteTask("bad")).toEqual({ success: false, error: "Failed to delete task" });
    expect(await toggleTask("bad", true)).toEqual({ success: false, error: "Failed to toggle task" });
  });

  it.each([
    ["5xx", () => fetchMock.mockResolvedValue(resp(503))],
    ["network", () => fetchMock.mockRejectedValue(new Error("net"))],
    ["401", () => fetchMock.mockResolvedValue(resp(401))],
    ["403", () => fetchMock.mockResolvedValue(resp(403))],
  ])("writes do not fall back on %s (one fetch each, Mongo untouched)", async (_n, arrange) => {
    arrange();
    expect(await createTask(form({ title: "t" }))).toEqual({ success: false, error: "Failed to create task" });
    expect(await updateTask(TID, form({ title: "t" }))).toEqual({ success: false, error: "Failed to update task" });
    expect(await deleteTask(TID)).toEqual({ success: false, error: "Failed to delete task" });
    expect(await toggleTask(TID, true)).toEqual({ success: false, error: "Failed to toggle task" });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(coll.insertOne).not.toHaveBeenCalled();
    expect(coll.updateOne).not.toHaveBeenCalled();
    expect(coll.findOne).not.toHaveBeenCalled();
    expect(coll.deleteOne).not.toHaveBeenCalled();
    expect(mockRevalidate).not.toHaveBeenCalled();
    expect(mockSendTaskEmail).not.toHaveBeenCalled();
  });

  it("getTasks maps Dates, leaves description as stored and applies sanitizeStoredName and Unknown", async () => {
    fetchMock.mockResolvedValue(
      resp(200, [
        {
          _id: "a",
          title: "A",
          completed: true,
          assignedTo: FRIEND,
          assignedToName: "pal@corp.io",
          createdBy: UID,
          createdByName: "Me jo@corp.io",
          deadline: "1970-01-01T00:00:00Z",
          createdAt: "2024-01-01T00:00:00Z",
        },
        { _id: "b", title: "B", completed: false, createdBy: UID },
      ])
    );
    const r = await getTasks();
    expect(r[0].deadline).toEqual(new Date(0));
    expect(r[0].createdAt).toBeInstanceOf(Date);
    expect(r[0].assignedToName).toBe("p***@c***.io");
    expect(r[0].createdByName).toBe("Me ***@c***.io");
    expect(r[1].description).toBeUndefined();
    expect(r[1].createdByName).toBe("Unknown");
    expect(r[1].assignedToName).toBeUndefined();
    expect(coll.find).not.toHaveBeenCalled();
  });

  it.each([
    ["500", () => fetchMock.mockResolvedValue(resp(500))],
    ["401", () => fetchMock.mockResolvedValue(resp(401))],
    ["403", () => fetchMock.mockResolvedValue(resp(403))],
    ["reject", () => fetchMock.mockRejectedValue(new Error("net"))],
    ["invalid json", () => fetchMock.mockResolvedValue(resp(200))],
  ])("getTasks falls back to Mongo on %s", async (_n, arrange) => {
    arrange();
    expect(await getTasks()).toEqual([]);
    expect(coll.find).toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith("action/getTasks", expect.anything(), expect.objectContaining({ step: "java-fallback" }));
  });

  it("writes use Mongo when config becomes invalid (nothing sent)", async () => {
    process.env.JAVA_API_SECRET = "short";
    expect(await createTask(form({ title: "t" }))).toEqual({ success: true, id: "m1" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("unauthenticated callers short-circuit before Java", async () => {
    mockAuth.mockResolvedValue(null);
    expect(await createTask(form({ title: "t" }))).toEqual({ success: false, error: "Unauthorized" });
    expect(await getTasks()).toEqual([]);
    expect(await updateTask(TID, form({ title: "t" }))).toEqual({ success: false, error: "Unauthorized" });
    expect(await deleteTask(TID)).toEqual({ success: false, error: "Unauthorized" });
    expect(await toggleTask(TID, true)).toEqual({ success: false, error: "Unauthorized" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("premise of quirk 1", () => {
  it("the installed bson serialises Invalid Date as epoch 0", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { serialize, deserialize } = require("bson") as typeof import("bson");
    const out = deserialize(serialize({ d: new Date("garbage") })) as { d: Date };
    expect(out.d.getTime()).toBe(0);
  });
});
