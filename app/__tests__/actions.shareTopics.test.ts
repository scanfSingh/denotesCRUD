/** @jest-environment node */
import { ObjectId } from "mongodb";
import { shareTopics } from "../actions";
import { logger } from "@/lib/logger";
import { __resetShareIndexesForTests } from "@/lib/topics/shareIndexes";

const ME = "507f1f77bcf86cd7994390ff";
const F = "507f1f77bcf86cd7994390ee"; // friend
const STRANGER = "507f1f77bcf86cd7994390dd";
const A = "507f1f77bcf86cd7994390aa";
const B = "507f1f77bcf86cd7994390bb";
const C = "507f1f77bcf86cd7994390cc";
const OTHERS = "507f1f77bcf86cd799439001"; // another user's topic
const MISSING = "507f1f77bcf86cd799439002";

const TOPICS_ERROR = "Some topics not found or you don't have permission";

const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
const mockSendTopic = jest.fn().mockResolvedValue(true);
jest.mock("@/lib/email", () => ({ sendTopicSharedEmail: (...a: unknown[]) => mockSendTopic(...a) }));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));

// ---- in-memory Mongo fake; `find` returns each matching document once, as Mongo does ----
type Doc = Record<string, any>;
function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, cond]: [string, any]) => {
    if (key === "$or") return (cond as Doc[]).some((f) => matches(doc, f));
    if (cond && typeof cond === "object" && "$in" in cond) {
      return cond.$in.some((v: unknown) => String(v) === String(doc[key]));
    }
    return String(doc[key]) === String(cond);
  });
}

let db: Record<string, Doc[]>;
let writes: { op: string; filter: Doc; update: Doc; options: Doc }[];
let events: string[];
const mockConnect = jest.fn();
const mockCreateIndex = jest.fn();
const tick = () => new Promise((r) => setImmediate(r));

// Pipeline evaluation: only the operators shareTopics uses; anything else throws.
function evaluate(expr: any, doc: Doc, now: Date): any {
  if (expr === "$$NOW") return now;
  if (typeof expr === "string") {
    if (expr.startsWith("$$")) throw new Error(`unsupported variable ${expr}`);
    return expr.startsWith("$") ? doc[expr.slice(1)] : expr;
  }
  if (Array.isArray(expr)) return expr.map((e) => evaluate(e, doc, now));
  if (!expr || typeof expr !== "object" || expr instanceof ObjectId || expr instanceof Date) return expr;
  const [[op, arg], ...rest] = Object.entries(expr) as [string, any][];
  if (rest.length) throw new Error("unsupported expression");
  if (op === "$literal") return arg;
  if (op === "$ifNull") return evaluate(arg[0], doc, now) ?? evaluate(arg[1], doc, now);
  if (op === "$setUnion") {
    const all = arg.flatMap((a: any) => evaluate(a, doc, now));
    return Array.from(new Map(all.map((v: unknown) => [String(v), v])).values());
  }
  throw new Error(`unsupported operator ${op}`);
}

function collection(name: string) {
  const list = () => (db[name] ??= []);
  return {
    find: (filter: Doc) => ({ toArray: async () => list().filter((d) => matches(d, filter)) }),
    // yields before reading, so a read-then-write implementation loses the race tests
    findOne: async (filter: Doc) => {
      await tick();
      return list().find((d) => matches(d, filter)) ?? null;
    },
    insertOne: async (doc: Doc) => {
      await tick();
      list().push({ _id: new ObjectId(), ...doc });
      return { insertedId: new ObjectId() };
    },
    createIndex: (...args: unknown[]) => {
      events.push("createIndex");
      return mockCreateIndex(name, ...args);
    },
    updateOne: async (filter: Doc, update: Doc, options: Doc = {}) => {
      events.push("updateOne");
      writes.push({ op: "updateOne", filter, update, options });
      await tick();
      // match-or-insert in one synchronous step, as the server does with the unique index
      let doc = list().find((d) => matches(d, filter));
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0 };
        doc = { _id: new ObjectId(), ...filter };
        list().push(doc);
      }
      const now = new Date();
      for (const stage of update as unknown as Doc[]) {
        if (Object.keys(stage).join() !== "$set") throw new Error("unsupported stage");
        const before = { ...doc };
        for (const [key, expr] of Object.entries(stage.$set)) doc[key] = evaluate(expr, before, now);
      }
      return { matchedCount: 1 };
    },
  };
}
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: () => mockConnect() },
}));

const oid = (id: string) => new ObjectId(id);
const OLD = new Date("2020-01-01T00:00:00Z");
const stored = () => db.sharedTopics.map((d) => d.topicIds.map(String).sort());
const existingShare = (...ids: string[]) => {
  db.sharedTopics = [
    {
      _id: new ObjectId(),
      sharedBy: oid(ME),
      sharedByName: "Old name",
      sharedWith: oid(F),
      topicIds: ids.map(oid),
      createdAt: OLD,
      updatedAt: OLD,
    },
  ];
};
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  jest.clearAllMocks();
  writes = [];
  events = [];
  __resetShareIndexesForTests();
  mockCreateIndex.mockReset().mockResolvedValue("ok");
  mockConnect.mockResolvedValue({ db: () => ({ collection }) });
  mockAuth.mockResolvedValue({ user: { id: ME } });
  db = {
    users: [
      { _id: oid(ME), name: "Me", email: "me@example.com" },
      { _id: oid(F), name: "Friend", email: "friend@example.com" },
      { _id: oid(STRANGER), name: "Stranger", email: "stranger@example.com" },
    ],
    friendRequests: [{ _id: new ObjectId(), from: oid(ME), to: oid(F), status: "accepted" }],
    topics: [
      { _id: oid(A), title: "Topic A", userId: oid(ME) },
      { _id: oid(B), title: "Topic B", userId: oid(ME) },
      { _id: oid(C), title: "Topic C", userId: oid(ME) },
      { _id: oid(OTHERS), title: "Not mine", userId: oid(STRANGER) },
    ],
    sharedTopics: [],
  };
});

describe("shareTopics duplicate ids", () => {
  const repeated = [A, A.toUpperCase(), ` ${A} `];

  it("stores a repeated id once on a first share", async () => {
    expect(await shareTopics(repeated, [F])).toEqual({ success: true });
    expect(writes.map((w) => w.op)).toEqual(["updateOne"]);
    expect(stored()).toEqual([[A]]);
  });

  it("stores a repeated id once on a repeat share", async () => {
    existingShare(B);
    expect(await shareTopics(repeated, [F])).toEqual({ success: true });
    expect(writes.map((w) => w.op)).toEqual(["updateOne"]);
    expect(stored()).toEqual([[A, B]]);
  });

  it("keeps an already shared topic once when shared again in upper case", async () => {
    existingShare(A);
    expect(await shareTopics([A.toUpperCase()], [F])).toEqual({ success: true });
    expect(stored()).toEqual([[A]]);
  });

  it("heals a stored duplicate, keeping other ids and adding new ones", async () => {
    existingShare(A, A, B);
    expect(await shareTopics([C], [F])).toEqual({ success: true });
    expect(stored()).toEqual([[A, B, C]]);
  });

  it("makes one share and one email for a repeated recipient", async () => {
    expect(await shareTopics([A], [F, F.toUpperCase(), ` ${F}`])).toEqual({ success: true });
    await flush();
    expect(writes.map((w) => w.op)).toEqual(["updateOne"]);
    expect(String(writes[0].filter.sharedWith)).toBe(F);
    expect(mockSendTopic).toHaveBeenCalledTimes(1);
  });

  it("lists each topic once in the email", async () => {
    await shareTopics([A, A.toUpperCase(), B], [F]);
    await flush();
    expect(mockSendTopic.mock.calls[0][3]).toEqual(["Topic A", "Topic B"]);
  });
});

describe("shareTopics rejections", () => {
  const expectRejected = async (topicIds: unknown, recipients: unknown, error: string) => {
    const result = await shareTopics(topicIds as string[], recipients as string[]);
    await flush();
    expect(result).toEqual({ success: false, error });
    expect(writes).toEqual([]);
    expect(mockCreateIndex).not.toHaveBeenCalled();
    expect(mockSendTopic).not.toHaveBeenCalled();
  };

  it.each([
    ["another user's topic", [OTHERS]],
    ["a missing topic", [MISSING]],
    ["another user's topic beside duplicates", [A, A.toUpperCase(), OTHERS]],
    ["a missing topic beside duplicates", [A, A.toUpperCase(), MISSING]],
  ])("rejects %s", async (_label, ids) => {
    await expectRejected(ids, [F], TOPICS_ERROR);
  });

  it.each([
    ["a short string", ["abc"]],
    ["a 12-character string", ["aaaaaaaaaaaa"]],
    ["a number", [42]],
    ["a non-array", A],
  ])("rejects %s as a topic id before any database work", async (_label, ids) => {
    await expectRejected(ids, [F], TOPICS_ERROR);
    expect(mockConnect).not.toHaveBeenCalled();
  });

  it.each([
    ["an invalid id", ["abc"], "Some users not found"],
    ["a non-string", [42], "Some users not found"],
    ["a non-array", F, "Some users not found"],
    ["the caller in upper case", [ME.toUpperCase()], "You cannot share topics with yourself"],
    ["a non-friend", [STRANGER], "You can only share topics with your friends"],
  ])("rejects %s as a recipient", async (_label, recipients, error) => {
    await expectRejected([A], recipients, error);
  });
});

describe("shareTopics concurrency", () => {
  it("keeps one record with both topics for two simultaneous first shares", async () => {
    const results = await Promise.all([shareTopics([A], [F]), shareTopics([B], [F])]);
    expect(results).toEqual([{ success: true }, { success: true }]);
    expect(stored()).toEqual([[A, B]]);
    expect(writes).toHaveLength(2);
    for (const w of writes) {
      expect(w.options).toEqual({ upsert: true });
      expect(Object.keys(w.filter).sort()).toEqual(["sharedBy", "sharedWith"]);
      expect([String(w.filter.sharedBy), String(w.filter.sharedWith)]).toEqual([ME, F]);
    }
  });

  it("keeps previous and both new topics for two simultaneous repeat shares", async () => {
    existingShare(A);
    const results = await Promise.all([shareTopics([B], [F]), shareTopics([C], [F])]);
    expect(results).toEqual([{ success: true }, { success: true }]);
    expect(stored()).toEqual([[A, B, C]]);
  });
});

describe("shareTopics stored record", () => {
  it("writes every field on a first share, storing a name starting with $ literally", async () => {
    db.users[0].name = "$name";
    expect(await shareTopics([A], [F])).toEqual({ success: true });
    const [doc] = db.sharedTopics;
    expect(doc.sharedByName).toBe("$name");
    for (const id of [doc.sharedBy, doc.sharedWith, ...doc.topicIds]) expect(id).toBeInstanceOf(ObjectId);
    expect([String(doc.sharedBy), String(doc.sharedWith)]).toEqual([ME, F]);
    expect(doc.createdAt).toBeInstanceOf(Date);
    expect(doc.updatedAt).toEqual(doc.createdAt);
  });

  it("keeps createdAt and sharedByName and moves updatedAt on a repeat share", async () => {
    existingShare(A);
    await shareTopics([B], [F]);
    const [doc] = db.sharedTopics;
    expect(doc.createdAt).toBe(OLD);
    expect(doc.sharedByName).toBe("Old name");
    expect(doc.updatedAt.getTime()).toBeGreaterThan(OLD.getTime());
  });
});

describe("shareTopics unique index", () => {
  it("ensures the index before the first write", async () => {
    await shareTopics([A], [F]);
    expect(events).toEqual(["createIndex", "updateOne"]);
    expect(mockCreateIndex).toHaveBeenCalledWith("sharedTopics", { sharedBy: 1, sharedWith: 1 }, { unique: true });
  });

  it("still shares when the index cannot be built, and retries on the next share", async () => {
    mockCreateIndex.mockRejectedValue(new Error("E11000 duplicate key"));
    expect(await shareTopics([A], [F])).toEqual({ success: true });
    expect(await shareTopics([B], [F])).toEqual({ success: true });
    expect(stored()).toEqual([[A, B]]);
    expect(mockCreateIndex).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith("lib/topics/shareIndexes", "Could not ensure share index", {
      operation: "ensureShareIndexes",
    });
  });
});
