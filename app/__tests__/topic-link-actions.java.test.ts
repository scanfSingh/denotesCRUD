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
import { linkTopics, unlinkTopics } from "../actions";

const UID = "507f1f77bcf86cd799439011";
const A = "507f1f77bcf86cd7994390aa";
const B = "507f1f77bcf86cd7994390bb";
const SELF_LINK = { success: false, error: "A topic cannot be linked to itself" };
const MIXED = "507F1f77BCF86cd7994390Aa";
const SELF_PAIRS = [
  [A, A],
  [A, A.toUpperCase()],
  [A.toUpperCase(), A],
  [MIXED, A],
];
// The mocked ObjectId keeps the raw string, so filters and updates show the ids actually used.
const written = () =>
  coll.updateOne.mock.calls.map(([filter, update]) => {
    const [op, change] = Object.entries(update as Record<string, { linkedTopics: unknown }>)[0];
    return [String(filter._id), op, String(change.linkedTopics)];
  });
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
const KEYS = ["JAVA_API_TOPIC_LINKS", "JAVA_API_ENABLED", "JAVA_API_URL", "JAVA_API_SECRET"];
const on = () => Object.assign(process.env, { JAVA_API_TOPIC_LINKS: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
const off = () => KEYS.forEach((k) => delete process.env[k]);

beforeEach(() => {
  jest.clearAllMocks();
  (global as any).fetch = fetchMock;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  coll.updateOne.mockResolvedValue({ matchedCount: 1 });
  coll.findOne.mockResolvedValue({ _id: "x" });
  off();
});

describe("topic links area off", () => {
  it.each([undefined, "1", "false"])("never calls fetch and uses Mongo (switch=%s)", async (v) => {
    Object.assign(process.env, { JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
    if (v !== undefined) process.env.JAVA_API_TOPIC_LINKS = v;
    expect(await linkTopics(A, B)).toEqual({ success: true });
    expect(await unlinkTopics(A, B)).toEqual({ success: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(coll.updateOne).toHaveBeenCalledTimes(4);
  });

  it("area on with a bad secret uses Mongo, sends nothing and warns", async () => {
    on();
    process.env.JAVA_API_SECRET = "short";
    expect(await linkTopics(A, B)).toEqual({ success: true });
    expect(await unlinkTopics(A, B)).toEqual({ success: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe("topic links on the Mongo path", () => {
  it.each(SELF_PAIRS)("rejects a self-link in any hex case and writes nothing (%s, %s)", async (x, y) => {
    expect(await linkTopics(x, y)).toEqual(SELF_LINK);
    expect(coll.updateOne).not.toHaveBeenCalled();
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("uses lowercase ids for uppercase input", async () => {
    expect(await linkTopics(A.toUpperCase(), B.toUpperCase())).toEqual({ success: true });
    expect(coll.findOne.mock.calls.map(([f]) => String(f._id))).toEqual([A, B]);
    expect(await unlinkTopics(A.toUpperCase(), B.toUpperCase())).toEqual({ success: true });
    expect(written()).toEqual([
      [A, "$addToSet", B],
      [B, "$addToSet", A],
      [A, "$pull", B],
      [B, "$pull", A],
    ]);
  });

  it("relinking a pair in a different case repeats the same $addToSet writes", async () => {
    expect(await linkTopics(A, B)).toEqual({ success: true });
    expect(await linkTopics(A, B.toUpperCase())).toEqual({ success: true });
    const writes = written();
    expect(writes).toHaveLength(4);
    expect(writes.slice(2)).toEqual(writes.slice(0, 2));
    expect(writes.every(([, op]) => op === "$addToSet")).toBe(true);
  });

  it("unlinks a stored self-link", async () => {
    expect(await unlinkTopics(A, A.toUpperCase())).toEqual({ success: true });
    expect(written()).toEqual([
      [A, "$pull", A],
      [A, "$pull", A],
    ]);
  });
});

describe("topic links area on", () => {
  beforeEach(on);

  it("link posts both ids with a bearer token for the session user and revalidates /topics", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await linkTopics(A, B)).toEqual({ success: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://x.example/api/v1/topic-links");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ topicId: A, linkedTopicId: B });
    const [h, p] = init.headers.Authorization.replace("Bearer ", "").split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString()).alg).toBe("HS256");
    expect(JSON.parse(Buffer.from(p, "base64url").toString()).sub).toBe(UID);
    expect(mockRevalidate).toHaveBeenCalledWith("/topics");
    expect(mockReindex).not.toHaveBeenCalled();
    expect(coll.updateOne).not.toHaveBeenCalled();
  });

  it.each(SELF_PAIRS)("rejects a self-link in any hex case with no fetch (%s, %s)", async (x, y) => {
    expect(await linkTopics(x, y)).toEqual(SELF_LINK);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("lowercases uppercase ids in the POST body and the DELETE path", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await linkTopics(A.toUpperCase(), B.toUpperCase())).toEqual({ success: true });
    expect(await unlinkTopics(A.toUpperCase(), B.toUpperCase())).toEqual({ success: true });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ topicId: A, linkedTopicId: B });
    expect(fetchMock.mock.calls[1][0]).toBe(`https://x.example/api/v1/topic-links/${A}/${B}`);
  });

  it("sends the DELETE for a self pair so a stored self-link can be removed", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await unlinkTopics(A, A.toUpperCase())).toEqual({ success: true });
    expect(fetchMock.mock.calls[0][0]).toBe(`https://x.example/api/v1/topic-links/${A}/${A}`);
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
  });

  it("maps 404 to Topic not found and 400 to the generic failure", async () => {
    fetchMock.mockResolvedValue(resp(404, { error: "Topic not found" }));
    expect(await linkTopics(A, B)).toEqual({ success: false, error: "Topic not found" });
    fetchMock.mockResolvedValue(resp(400, { error: "Invalid id" }));
    expect(await linkTopics("bad", B)).toEqual({ success: false, error: "Failed to link topics" });
    expect(await unlinkTopics("bad", B)).toEqual({ success: false, error: "Failed to unlink topics" });
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("quirk 11: unlink deletes with both ids in the path and succeeds for any valid pair", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await unlinkTopics(A, B)).toEqual({ success: true });
    expect(fetchMock.mock.calls[0][0]).toBe(`https://x.example/api/v1/topic-links/${A}/${B}`);
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
    expect(mockRevalidate).toHaveBeenCalledWith("/topics");
  });

  it.each([
    ["5xx", () => fetchMock.mockResolvedValue(resp(503))],
    ["network", () => fetchMock.mockRejectedValue(new Error("net"))],
    ["401", () => fetchMock.mockResolvedValue(resp(401))],
    ["403", () => fetchMock.mockResolvedValue(resp(403))],
  ])("writes do not fall back on %s", async (_n, arrange) => {
    arrange();
    expect(await linkTopics(A, B)).toEqual({ success: false, error: "Failed to link topics" });
    expect(await unlinkTopics(A, B)).toEqual({ success: false, error: "Failed to unlink topics" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(coll.updateOne).not.toHaveBeenCalled();
    expect(coll.findOne).not.toHaveBeenCalled();
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("unauthenticated callers short-circuit before Java", async () => {
    mockAuth.mockResolvedValue(null);
    expect(await linkTopics(A, B)).toEqual({ success: false, error: "Unauthorized" });
    expect(await unlinkTopics(A, B)).toEqual({ success: false, error: "Unauthorized" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
