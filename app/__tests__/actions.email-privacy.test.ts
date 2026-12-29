/** @jest-environment node */
const SENT = "sentinel.user@secret-corp.com";
const ME = "000000000000000000000001";
const U1 = "000000000000000000000002"; // friend, name == sentinel email
const U2 = "000000000000000000000003"; // pending, name == sentinel email
const U3 = "000000000000000000000004"; // plain-named, no friendship
const ADMIN = "000000000000000000000005";
const TOPIC = "0000000000000000000000a1";

const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id?: string) {}
    toString() {
      return String(this.id);
    }
  },
}));
jest.mock("bcryptjs", () => ({ __esModule: true, default: {} }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
const mockSendFriend = jest.fn().mockResolvedValue(true);
const mockSendTask = jest.fn().mockResolvedValue(true);
const mockSendTopic = jest.fn().mockResolvedValue(true);
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: (...a: unknown[]) => mockSendTopic(...a),
  sendFriendRequestEmail: (...a: unknown[]) => mockSendFriend(...a),
  sendTaskAssignedEmail: (...a: unknown[]) => mockSendTask(...a),
  sendVerificationEmail: jest.fn(),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("@/lib/topics/shareIndexes", () => ({ ensureShareIndexes: jest.fn() }));

// ---- in-memory Mongo fake (supports only the operators the actions use) ----
type Doc = Record<string, any>;
const str = (v: unknown) => (v && typeof v === "object" && "toString" in (v as object) ? String(v) : v);

function fieldMatches(value: any, cond: any): boolean {
  if (cond instanceof RegExp) return typeof value === "string" && cond.test(value);
  if (cond && typeof cond === "object" && !(cond as any).id && !Array.isArray(cond)) {
    return Object.entries(cond).every(([op, arg]: [string, any]) => {
      if (op === "$ne") return str(value) !== str(arg);
      if (op === "$in") return arg.some((a: any) => (Array.isArray(value) ? value.some((v) => str(v) === str(a)) : str(value) === str(a)));
      if (op === "$regex") return typeof value === "string" && new RegExp(arg, (cond as any).$options).test(value);
      if (op === "$options") return true;
      if (op === "$not") return !fieldMatches(value, arg);
      throw new Error(`unsupported op ${op}`);
    });
  }
  if (Array.isArray(value)) return value.some((v) => str(v) === str(cond));
  return str(value) === str(cond);
}
function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([k, cond]) => {
    if (k === "$or") return (cond as Doc[]).some((f) => matches(doc, f));
    if (k === "$and") return (cond as Doc[]).every((f) => matches(doc, f));
    return fieldMatches(doc[k], cond);
  });
}

const oid = (id: string) => ({ id, toString: () => id });
let db: Record<string, Doc[]>;
let filters: Record<string, Doc[]>;
let writes: { collection: string; op: string; doc: Doc }[];
let mongoDown = false;

function collection(name: string) {
  const list = () => db[name] ?? (db[name] = []);
  const cursor = (docs: Doc[]) => {
    const c: any = {
      sort: () => c,
      limit: (n: number) => ((docs = docs.slice(0, n)), c),
      toArray: async () => docs,
    };
    return c;
  };
  return {
    find: (filter: Doc = {}) => {
      (filters[name] ??= []).push(filter);
      return cursor(list().filter((d) => matches(d, filter)));
    },
    findOne: async (filter: Doc) => list().find((d) => matches(d, filter)) ?? null,
    // Counts are not under test here; empty results make every count 0.
    aggregate: () => ({ toArray: async () => [] }),
    countDocuments: async (filter: Doc = {}) => list().filter((d) => matches(d, filter)).length,
    insertOne: async (doc: Doc) => {
      writes.push({ collection: name, op: "insertOne", doc });
      return { insertedId: oid("new-id") };
    },
    updateOne: async (filter: Doc, update: Doc) => {
      writes.push({ collection: name, op: "updateOne", doc: update });
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };
}
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => {
      if (mongoDown) throw new Error(`mongo down for ${SENT}`);
      return { db: () => ({ collection }) };
    },
  },
}));

import * as actions from "../actions";

function seed() {
  const t = new Date();
  db = {
    users: [
      { _id: oid(ME), name: "Me Self", email: "me.self@mine.com" },
      { _id: oid(U1), name: SENT, email: SENT },
      { _id: oid(U2), name: SENT, email: "pending.person@secret-corp.com" },
      { _id: oid(U3), name: "Zed Zebra", email: "zed@gmail.com" },
      { _id: oid(ADMIN), name: "Admin", email: "admin@example.com", isAdmin: true },
    ],
    friendRequests: [
      { _id: oid("fr1"), from: oid(ME), to: oid(U1), status: "accepted", fromName: "Me", toName: SENT },
      { _id: oid("fr2"), from: oid(ME), to: oid(U2), status: "pending", fromName: SENT, toName: `Pending ${SENT}`, createdAt: t, updatedAt: t },
      { _id: oid("fr3"), from: oid(U1), to: oid(ME), status: "pending", fromName: SENT, toName: SENT, createdAt: t, updatedAt: t },
    ],
    tasks: [
      { _id: oid("t1"), title: "T", userId: oid(U1), createdBy: oid(U1), createdByName: SENT, assignedTo: oid(ME), assignedToName: SENT, createdAt: t },
      { _id: oid("t2"), title: "T2", userId: oid(ME), createdBy: oid(ME), assignedTo: oid(U1), createdAt: t },
    ],
    topics: [{ _id: oid(TOPIC), title: "Topic", userId: oid(ME) }],
    sharedTopics: [
      { _id: oid("s1"), sharedBy: oid(U1), sharedByName: SENT, sharedWith: oid(ME), topicIds: [oid(TOPIC)], createdAt: t },
      { _id: oid("s2"), sharedBy: oid(ME), sharedByName: "Me", sharedWith: oid(U1), topicIds: [oid(TOPIC)], createdAt: t },
    ],
  };
}
const expectNoSentinel = (result: unknown) => {
  const json = JSON.stringify(result);
  expect(json).not.toContain("sentinel.user");
  expect(json).not.toContain("@secret-corp.com");
};

beforeEach(() => {
  jest.clearAllMocks();
  filters = {};
  writes = [];
  mongoDown = false;
  seed();
  mockAuth.mockResolvedValue({ user: { id: ME } });
});

describe("no other-user full email in action JSON", () => {
  it("getFriends", async () => {
    const r = await actions.getFriends();
    expectNoSentinel(r);
    expect(r[0]).toEqual({ _id: U1, name: "s***@s***.com", maskedEmail: "s***@s***.com", friendshipId: "fr1" });
  });

  it("getFriendsForSharing", async () => {
    const r = await actions.getFriendsForSharing();
    expectNoSentinel(r);
    expect(r).toEqual([{ _id: U1, name: "s***@s***.com", maskedEmail: "s***@s***.com" }]);
  });

  it("searchUsers", async () => {
    const r = await actions.searchUsers(SENT);
    expect(r.length).toBe(1);
    expectNoSentinel(r);
    expect(r[0].maskedEmail).toBe("s***@s***.com");
  });

  it("getPendingFriendRequests", async () => {
    const r = await actions.getPendingFriendRequests();
    expect(r.sent.length + r.received.length).toBeGreaterThan(0);
    expectNoSentinel(r);
    expect(JSON.stringify(r)).toContain("s***@s***.com");
  });

  it("getTasks", async () => {
    const r = await actions.getTasks();
    expect(r.length).toBe(2);
    expectNoSentinel(r);
  });

  it("getSharedTopics", async () => {
    const r = await actions.getSharedTopics();
    expect(r.length).toBe(1);
    expectNoSentinel(r);
  });

  it("getSharedTopicsByMe", async () => {
    const r = await actions.getSharedTopicsByMe();
    expect(r.length).toBe(1);
    expectNoSentinel(r);
    expect(JSON.stringify(r)).toContain("s***@s***.com");
  });
});

describe("types", () => {
  it("Friend has no email field", async () => {
    const [friend] = await actions.getFriends();
    // @ts-expect-error email was removed from Friend
    void friend.email;
    expect((friend as unknown as Record<string, unknown>).email).toBeUndefined();
  });

  it("getAllUsers is removed", () => {
    expect((actions as Record<string, unknown>).getAllUsers).toBeUndefined();
  });
});

describe("searchUsers matching rules", () => {
  it("matches by name substring, case-insensitively", async () => {
    const r = await actions.searchUsers("zEb");
    expect(r.map((u) => u._id)).toEqual([U3]);
    expect(r[0].maskedEmail).toBe("***@gmail.com".replace("***", "z***"));
  });

  it("matches an exact email in any case with padding, returned masked", async () => {
    const r = await actions.searchUsers("  ZED@Gmail.com ");
    expect(r.map((u) => u._id)).toEqual([U3]);
    expect(JSON.stringify(r)).not.toContain("zed@gmail.com");
  });

  it("does not match partial emails", async () => {
    expect(await actions.searchUsers("secret")).toEqual([]);
    expect(await actions.searchUsers("zed@gm")).toEqual([]);
    expect(await actions.searchUsers("gmail")).toEqual([]);
  });

  it("does not match a user whose stored name is their email on a partial query", async () => {
    expect(await actions.searchUsers("sentinel")).toEqual([]);
  });

  it("escapes regex metacharacters", async () => {
    await expect(actions.searchUsers("(")).resolves.toEqual([]);
    expect(await actions.searchUsers(".*")).toEqual([]);
    const nameClause = filters.users.at(-1)!.$or[0].$and[0].name.$regex as string;
    expect(nameClause).toBe("\\.\\*");
    const emailClause = filters.users.at(-1)!.$or[1].email.$regex as string;
    expect(emailClause).toBe("^\\.\\*$");
  });

  it("excludes the current user and ignores too-short queries", async () => {
    expect((await actions.searchUsers("me.self@mine.com")).length).toBe(0);
    expect((await actions.searchUsers("Me Self")).length).toBe(0);
    expect(await actions.searchUsers("z")).toEqual([]);
  });
});

describe("persisted names are never raw emails", () => {
  const noRaw = (v: unknown) => {
    const json = JSON.stringify(v);
    expect(json).not.toContain("sentinel.user");
    expect(json).not.toContain("pending.person@");
  };

  beforeEach(() => {
    // strip names so the fallback path is exercised
    db.users.forEach((u) => {
      if (u._id.toString() !== ADMIN) delete u.name;
    });
    db.users.find((u) => u._id.toString() === ME)!.email = "me.self@mine.com";
  });

  it("sendFriendRequest persists masked names and emails the real address", async () => {
    const res = await actions.sendFriendRequest(U3);
    expect(res.success).toBe(true);
    const w = writes.find((x) => x.collection === "friendRequests")!;
    expect(w.doc.fromName).toBe("m***@m***.com");
    expect(w.doc.toName).toBe("z***@gmail.com");
    noRaw(w.doc);
    expect(mockSendFriend.mock.calls[0][0]).toBe("zed@gmail.com");
    expect(mockSendFriend.mock.calls[0][1]).toBe("z***@gmail.com");
    expect(mockSendFriend.mock.calls[0][2]).toBe("m***@m***.com");
  });

  it("createTask persists masked names and emails the real address", async () => {
    const fd = new FormData();
    fd.set("title", "Do it");
    fd.set("assignedTo", U1);
    const res = await actions.createTask(fd);
    expect(res.success).toBe(true);
    const w = writes.find((x) => x.collection === "tasks")!;
    expect(w.doc.createdByName).toBe("m***@m***.com");
    expect(w.doc.assignedToName).toBe("s***@s***.com");
    noRaw(w.doc);
    expect(mockSendTask.mock.calls[0][0]).toBe(SENT);
    expect(mockSendTask.mock.calls[0][1]).toBe("s***@s***.com");
    expect(mockSendTask.mock.calls[0][2]).toBe("m***@m***.com");
  });

  it("updateTask persists masked names and emails the real address", async () => {
    const fd = new FormData();
    fd.set("title", "Do it");
    fd.set("assignedTo", U1);
    fd.set("completed", "false");
    const res = await actions.updateTask("t2", fd);
    expect(res.success).toBe(true);
    const w = writes.find((x) => x.collection === "tasks" && x.op === "updateOne")!;
    expect(w.doc.$set.assignedToName).toBe("s***@s***.com");
    noRaw(w.doc);
    // t2 is already assigned to U1, so no new notification; reassign a different friend
  });

  it("updateTask notification uses sanitised names for a newly assigned friend", async () => {
    db.tasks.find((t) => t._id.toString() === "t2")!.assignedTo = oid(U3);
    const fd = new FormData();
    fd.set("title", "Do it");
    fd.set("assignedTo", U1);
    fd.set("completed", "false");
    await actions.updateTask("t2", fd);
    expect(mockSendTask.mock.calls[0][0]).toBe(SENT);
    expect(mockSendTask.mock.calls[0][1]).not.toContain("@secret");
    expect(mockSendTask.mock.calls[0][2]).toBe("m***@m***.com");
  });

  it("shareTopics persists masked sharer name and emails the real address", async () => {
    db.sharedTopics = [];
    const res = await actions.shareTopics([TOPIC], [U1]);
    expect(res.success).toBe(true);
    const w = writes.find((x) => x.collection === "sharedTopics")!;
    // the write is a pipeline update; the name is the $ifNull fallback
    expect(w.doc[0].$set.sharedByName).toEqual({ $ifNull: ["$sharedByName", { $literal: "m***@m***.com" }] });
    noRaw(w.doc);
    await new Promise((r) => setImmediate(r));
    expect(mockSendTopic.mock.calls[0][0]).toBe(SENT);
    expect(mockSendTopic.mock.calls[0][1]).toBe("s***@s***.com");
    expect(mockSendTopic.mock.calls[0][2]).toBe("m***@m***.com");
  });
});

describe("own and admin emails", () => {
  it("getUserProfile returns the caller's own email", async () => {
    const p = await actions.getUserProfile();
    expect(p?.email).toBe("me.self@mine.com");
  });

  it("getAllUsersForAdmin returns full emails for an admin", async () => {
    mockAuth.mockResolvedValue({ user: { id: ADMIN } });
    const r = await actions.getAllUsersForAdmin();
    expect(r.map((u: { email: string }) => u.email)).toContain(SENT);
  });

  it("getAllUsersForAdmin returns [] for a non-admin", async () => {
    expect(await actions.getAllUsersForAdmin()).toEqual([]);
  });
});

describe("logging never includes emails", () => {
  it("searchUsers, getFriends and sendFriendRequest", async () => {
    mongoDown = true;
    await actions.searchUsers(SENT);
    await actions.getFriends();
    await actions.sendFriendRequest(U1);
    expect(mockLogError).toHaveBeenCalled();
    for (const call of mockLogError.mock.calls) {
      const [scope, , ctx] = call;
      expect(JSON.stringify([scope, ctx])).not.toContain("sentinel.user");
      expect(JSON.stringify(ctx ?? {})).not.toContain("secret-corp");
    }
  });
});
