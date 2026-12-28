/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));

const coll = { insertOne: jest.fn(), find: jest.fn(), findOne: jest.fn(), updateOne: jest.fn() };
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => coll }) }) },
}));
jest.mock("@/lib/db/indexes", () => ({ ensureAppIndexes: jest.fn() }));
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
jest.mock("@/lib/jobReady/stateStore", () => ({ addDismissedCvKey: jest.fn() }));

import { ObjectId } from "mongodb";
import { createTopic, updateTopic } from "../actions";
import { SELF_PARENT_ERROR, SUBTREE_PARENT_ERROR } from "@/lib/topics/parent";

const UID = "507f1f77bcf86cd799439011";
const A = "507f1f77bcf86cd7994390aa";
const B = "507f1f77bcf86cd7994390bb";
const C = "507f1f77bcf86cd7994390cc";
const OUT = "507f1f77bcf86cd7994390dd";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  Object.entries(o).forEach(([k, v]) => f.set(k, v));
  return f;
};
const move = (parentTopicId: string, topicId = A) => updateTopic(topicId, form({ title: "t", parentTopicId }));
const written = () => coll.updateOne.mock.calls[0][1].$set;

/** Children by parent id, served through `find` the way Mongo would. */
function stored(children: Record<string, string[]>, parentTopicId?: unknown) {
  coll.findOne.mockResolvedValue({ parentTopicId });
  coll.find.mockImplementation((filter: { parentTopicId: { $in: unknown[] } }) => ({
    toArray: async () =>
      Array.from(new Set(filter.parentTopicId.$in.map(String)))
        .flatMap((id) => children[id] ?? [])
        .map((id) => ({ _id: new ObjectId(id) })),
  }));
}

const fetchMock = jest.fn();
const resp = (status: number, body?: unknown) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);
const off = () => ["JAVA_API_TOPICS", "JAVA_API_URL", "JAVA_API_SECRET"].forEach((k) => delete process.env[k]);

beforeEach(() => {
  jest.clearAllMocks();
  (global as unknown as { fetch: jest.Mock }).fetch = fetchMock;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  coll.insertOne.mockResolvedValue({ insertedId: "new" });
  coll.updateOne.mockResolvedValue({ matchedCount: 1 });
  stored({});
  off();
});
afterAll(off);

const expectRejected = (result: unknown, error: string) => {
  expect(result).toEqual({ success: false, error });
  expect(coll.updateOne).not.toHaveBeenCalled();
  expect(mockRevalidate).not.toHaveBeenCalled();
  expect(mockReindex).not.toHaveBeenCalled();
};

describe("Mongo path", () => {
  it.each([
    ["same", A, A],
    ["uppercase", A.toUpperCase(), A],
    ["mixed case and padded", `  ${A.slice(0, 20)}${A.slice(20).toUpperCase()} `, A],
    ["uppercase topicId", A, A.toUpperCase()],
  ])("rejects the topic's own id: %s", async (_n, parent, topicId) => {
    expectRejected(await move(parent, topicId), SELF_PARENT_ERROR);
  });

  it.each([
    ["child", B],
    ["grandchild", C],
    ["uppercase id", C.toUpperCase()],
  ])("rejects a descendant: %s", async (_n, parent) => {
    stored({ [A]: [B], [B]: [C] });
    expectRejected(await move(parent), SUBTREE_PARENT_ERROR);
    const owner = coll.findOne.mock.calls[0][0].userId;
    expect(String(owner)).toBe(UID);
    expect(coll.find).toHaveBeenCalled();
    for (const [filter] of coll.find.mock.calls) {
      expect(String(filter.userId)).toBe(UID);
      const forms = filter.parentTopicId.$in as unknown[];
      expect(forms.some((f) => typeof f === "string")).toBe(true);
      expect(forms.some((f) => f instanceof ObjectId)).toBe(true);
    }
  });

  it("reports a missing topic before writing", async () => {
    coll.findOne.mockResolvedValue(null);
    expectRejected(await move(OUT), "Topic not found");
  });

  it("allows an unrelated topic, a grandparent or a sibling and stores it lowercase", async () => {
    stored({ [B]: [A, OUT], [C]: [B] }, B);
    for (const parent of [C, OUT]) {
      coll.updateOne.mockClear();
      expect(await move(` ${parent.toUpperCase()} `)).toEqual({ success: true });
      expect(written().parentTopicId).toBe(parent);
    }
  });

  it("clears on empty, and leaves the parent alone when absent or blank, without reading", async () => {
    await move("");
    expect(written().parentTopicId).toBeNull();
    for (const fields of [{ title: "t" }, { title: "t", parentTopicId: "   " }] as Record<string, string>[]) {
      coll.updateOne.mockClear();
      expect(await updateTopic(A, form(fields))).toEqual({ success: true });
      expect("parentTopicId" in written()).toBe(false);
    }
    expect(coll.findOne).not.toHaveBeenCalled();
    expect(coll.find).not.toHaveBeenCalled();
  });

  it("keeps a non-hex parent without walking", async () => {
    expect(await move(" p1 ")).toEqual({ success: true });
    expect(written().parentTopicId).toBe("p1");
    expect(coll.find).not.toHaveBeenCalled();
  });

  it("terminates when the stored data below the topic already loops", async () => {
    stored({ [A]: [B], [B]: [A] });
    expect(await move(OUT)).toEqual({ success: true });
  });

  it("fails an oversize subtree with the generic error and no write", async () => {
    stored({ [A]: Array.from({ length: 10_000 }, () => new ObjectId().toString()) });
    expectRejected(await move(OUT), "Failed to update topic");
  });

  it.each([
    ["to no parent", ""],
    ["to an outside parent", OUT],
  ])("repairs a looped topic %s", async (_n, parent) => {
    stored({ [A]: [B], [B]: [A] }, B);
    expect(await move(parent)).toEqual({ success: true });
    expect(written().parentTopicId).toBe(parent || null);
  });

  it.each([
    ["two-topic loop", B, B],
    ["self-parented", A, A],
    ["submitted uppercase", B.toUpperCase(), B],
    ["stored uppercase", B, B.toUpperCase()],
    ["stored ObjectId", B, new ObjectId(B)],
  ])("saves a title edit with an unchanged parent: %s", async (_n, submitted, current) => {
    stored({ [A]: [B], [B]: [A] }, current);
    expect(await updateTopic(A, form({ title: "Renamed", parentTopicId: submitted }))).toEqual({ success: true });
    expect(written().title).toBe("Renamed");
    expect("parentTopicId" in written()).toBe(false);
    expect(coll.find).not.toHaveBeenCalled();
  });

  it("stores a new topic's parent trimmed and lowercased", async () => {
    await createTopic(form({ title: "t", parentTopicId: ` ${B.toUpperCase()} ` }));
    expect(coll.insertOne.mock.calls[0][0].parentTopicId).toBe(B);
  });
});

describe("Java path", () => {
  beforeEach(() => {
    Object.assign(process.env, {
      JAVA_API_TOPICS: "true",
      JAVA_API_URL: "https://x.example",
      JAVA_API_SECRET: "dummy-secret-dummy-secret-dummy-secret-0000",
    });
  });

  const expectNoMongo = () => {
    expect(coll.findOne).not.toHaveBeenCalled();
    expect(coll.find).not.toHaveBeenCalled();
    expect(coll.updateOne).not.toHaveBeenCalled();
  };

  it.each([A, A.toUpperCase(), `  ${A} `])("sends the own id (%s) and returns Java's answer", async (parent) => {
    fetchMock.mockResolvedValue(resp(400, { error: SELF_PARENT_ERROR }));
    expectRejected(await move(parent), SELF_PARENT_ERROR);
    expect(sentBody().parentTopicId).toBe(A);
    expectNoMongo();
  });

  it("passes the subtree message through", async () => {
    fetchMock.mockResolvedValue(resp(400, { error: SUBTREE_PARENT_ERROR }));
    expectRejected(await move(C), SUBTREE_PARENT_ERROR);
    expectNoMongo();
  });

  it("sends the parent lowercase on create and update, and blank values as they are", async () => {
    fetchMock.mockResolvedValue(resp(201, { id: "j1" }));
    await createTopic(form({ title: "t", parentTopicId: ` ${B.toUpperCase()} ` }));
    expect(sentBody().parentTopicId).toBe(B);
    fetchMock.mockResolvedValue(resp(204));
    for (const parent of ["", "  "]) {
      fetchMock.mockClear();
      await move(parent);
      expect(sentBody().parentTopicId).toBe(parent);
    }
  });
});
