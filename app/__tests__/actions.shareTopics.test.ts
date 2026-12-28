/** @jest-environment node */
import { ObjectId } from "mongodb";
import { shareTopics } from "../actions";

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
let writes: { op: string; doc: Doc }[];
const mockConnect = jest.fn();

function collection(name: string) {
  const list = () => db[name] ?? [];
  return {
    find: (filter: Doc) => ({ toArray: async () => list().filter((d) => matches(d, filter)) }),
    findOne: async (filter: Doc) => list().find((d) => matches(d, filter)) ?? null,
    insertOne: async (doc: Doc) => {
      writes.push({ op: "insertOne", doc });
      return { insertedId: new ObjectId() };
    },
    updateOne: async (_filter: Doc, update: Doc) => {
      writes.push({ op: "updateOne", doc: update.$set });
      return { matchedCount: 1 };
    },
  };
}
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: () => mockConnect() },
}));

const oid = (id: string) => new ObjectId(id);
const written = () => writes.map((w) => w.doc.topicIds.map(String));
const existingShare = (...ids: string[]) => {
  db.sharedTopics = [{ _id: new ObjectId(), sharedBy: oid(ME), sharedWith: oid(F), topicIds: ids.map(oid) }];
};
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  jest.clearAllMocks();
  writes = [];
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
    expect(writes.map((w) => w.op)).toEqual(["insertOne"]);
    expect(written()).toEqual([[A]]);
  });

  it("stores a repeated id once on a repeat share", async () => {
    existingShare(B);
    expect(await shareTopics(repeated, [F])).toEqual({ success: true });
    expect(writes.map((w) => w.op)).toEqual(["updateOne"]);
    expect(written()).toEqual([[B, A]]);
  });

  it("keeps an already shared topic once when shared again in upper case", async () => {
    existingShare(A);
    expect(await shareTopics([A.toUpperCase()], [F])).toEqual({ success: true });
    expect(written()).toEqual([[A]]);
  });

  it("heals a stored duplicate, keeping other ids and adding new ones", async () => {
    existingShare(A, A, B);
    expect(await shareTopics([C], [F])).toEqual({ success: true });
    expect(written()).toEqual([[A, B, C]]);
  });

  it("makes one share and one email for a repeated recipient", async () => {
    expect(await shareTopics([A], [F, F.toUpperCase(), ` ${F}`])).toEqual({ success: true });
    await flush();
    expect(writes.map((w) => w.op)).toEqual(["insertOne"]);
    expect(String(writes[0].doc.sharedWith)).toBe(F);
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
