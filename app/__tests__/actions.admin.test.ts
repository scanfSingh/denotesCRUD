/** @jest-environment node */
export {};
const SENT = "sentinel.person@secret-corp.com";
const ENV_ADMIN_EMAIL = "boss@env-admin.com";

const ME = "0000000000000000000000a1"; // db admin, the caller
const OTHER = "0000000000000000000000a2"; // db admin
const ENVU = "0000000000000000000000a3"; // admin through ADMIN_EMAIL
const PLAIN = "0000000000000000000000a4"; // plain user, sentinel email
const BAD = "not-an-object-id";

const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
let sessionUserId: string | null = ME;
jest.mock("@/lib/auth", () => ({
  auth: async () => (sessionUserId ? { user: { id: sessionUserId } } : null),
}));
jest.mock("mongodb", () => ({
  ObjectId: class {
    static isValid(v: string) {
      return /^[0-9a-f]{24}$/.test(String(v));
    }
    constructor(public id: string) {}
    toString() {
      return String(this.id);
    }
  },
}));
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
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));

type Doc = Record<string, any>;
const str = (v: unknown) => String(v);
function fieldMatches(value: any, cond: any): boolean {
  if (cond && typeof cond === "object" && !Array.isArray(cond) && !("id" in cond)) {
    return Object.entries(cond).every(([op, arg]: [string, any]) => {
      if (op === "$ne") return str(value) !== str(arg);
      if (op === "$in") return arg.some((a: any) => (a instanceof RegExp ? a.test(str(value)) : str(value) === str(a)));
      throw new Error(`unsupported op ${op}`);
    });
  }
  return str(value) === str(cond);
}
function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([k, cond]) =>
    k === "$or" ? (cond as Doc[]).some((f) => matches(doc, f)) : fieldMatches(doc[k], cond)
  );
}

let db: Record<string, Doc[]>;
let updates: { filter: Doc; update: Doc }[];
let countOverride: number | null = null;
let lastCountFilter: Doc | null = null;
function collection(name: string) {
  const list = () => db[name] ?? [];
  const cursor = (docs: Doc[]) => {
    const c: any = { sort: () => c, limit: (n: number) => ((docs = docs.slice(0, n)), c), toArray: async () => docs };
    return c;
  };
  return {
    find: (f: Doc = {}) => cursor(list().filter((d) => matches(d, f))),
    findOne: async (f: Doc) => list().find((d) => matches(d, f)) ?? null,
    countDocuments: async (f: Doc = {}) => {
      if (f.$or && f._id) {
        lastCountFilter = f;
        if (countOverride !== null) return countOverride;
      }
      return list().filter((d) => matches(d, f)).length;
    },
    updateOne: async (filter: Doc, update: Doc) => {
      updates.push({ filter, update });
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };
}
let mongoDown = false;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => {
      if (mongoDown) throw new Error(`mongo down for ${SENT}`);
      return { db: () => ({ collection }) };
    },
  },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const actions = require("../actions") as typeof import("../actions");

const originalAdminEmail = process.env.ADMIN_EMAIL;
afterEach(() => {
  if (originalAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
  else process.env.ADMIN_EMAIL = originalAdminEmail;
});

const oid = (id: string) => ({ id, toString: () => id });

beforeEach(() => {
  jest.clearAllMocks();
  process.env.ADMIN_EMAIL = ENV_ADMIN_EMAIL;
  mongoDown = false;
  sessionUserId = ME;
  updates = [];
  countOverride = null;
  lastCountFilter = null;
  db = {
    users: [
      { _id: oid(ME), name: "Me", email: "me@x.com", isAdmin: true, emailVerified: true, createdAt: new Date() },
      { _id: oid(OTHER), name: "Other Admin", email: "other@x.com", isAdmin: true },
      { _id: oid(ENVU), name: "Env", email: ENV_ADMIN_EMAIL, emailVerified: true },
      { _id: oid(PLAIN), name: SENT, email: SENT, emailVerified: true },
    ],
    topics: [],
    notes: [],
    tasks: [],
  };
});

const noSentinel = (v: unknown) => expect(JSON.stringify(v)).not.toContain("sentinel.person");

describe("setUserAdmin", () => {
  it("refuses a non-admin caller and writes nothing", async () => {
    sessionUserId = PLAIN;
    const res = await actions.setUserAdmin(OTHER, false);
    expect(res).toEqual({ success: false, error: "Unauthorized" });
    expect(updates).toHaveLength(0);
  });

  it("returns an error for an invalid or unknown id", async () => {
    expect((await actions.setUserAdmin(BAD, true)).success).toBe(false);
    const res = await actions.setUserAdmin("0000000000000000000000ff", true);
    expect(res).toEqual({ success: false, error: "User not found" });
    expect(updates).toHaveLength(0);
  });

  it("blocks removing your own admin role", async () => {
    const res = await actions.setUserAdmin(ME, false);
    expect(res).toEqual({ success: false, error: "You can't remove your own admin access. Ask another admin." });
    expect(updates).toHaveLength(0);
  });

  it("blocks removing an env (ADMIN_EMAIL) admin", async () => {
    const res = await actions.setUserAdmin(ENVU, false);
    expect(res.success).toBe(false);
    expect(res.error).toContain("ADMIN_EMAIL");
    expect(updates).toHaveLength(0);
  });

  it("refuses to remove the last remaining admin and passes the right count filter", async () => {
    // Normally the caller is always another admin; simulate the race where the
    // caller's own admin status vanishes between the permission check and the count.
    countOverride = 0;
    const res = await actions.setUserAdmin(OTHER, false);
    expect(res).toEqual({ success: false, error: "You can't remove the last admin." });
    expect(updates).toHaveLength(0);
    expect(lastCountFilter).toEqual({
      _id: { $ne: expect.anything() },
      $or: [{ isAdmin: true }, { email: { $in: [expect.any(RegExp)] }, emailVerified: true }],
    });
    const [re] = (lastCountFilter as any).$or[1].email.$in as RegExp[];
    expect(re.test(ENV_ADMIN_EMAIL)).toBe(true);
    expect(re.test(ENV_ADMIN_EMAIL.toUpperCase())).toBe(true);
    expect(re.test("x" + ENV_ADMIN_EMAIL)).toBe(false);
  });

  it("omits the email clause from the count when ADMIN_EMAIL is unset", async () => {
    delete process.env.ADMIN_EMAIL;
    countOverride = 0;
    const res = await actions.setUserAdmin(OTHER, false);
    expect(res).toEqual({ success: false, error: "You can't remove the last admin." });
    expect(lastCountFilter).toEqual({ _id: { $ne: expect.anything() }, $or: [{ isAdmin: true }] });
  });

  it("with ADMIN_EMAIL unset the env user is a normal member and can be demoted", async () => {
    delete process.env.ADMIN_EMAIL;
    // ENVU has no isAdmin flag: removal proceeds as a plain write, not the env refusal.
    const res = await actions.setUserAdmin(ENVU, false);
    expect(res).toEqual({ success: true });
  });

  it("refuses removing a mixed-case stored env admin", async () => {
    db.users.find((u) => str(u._id) === ENVU)!.email = "Boss@Env-Admin.com";
    const res = await actions.setUserAdmin(ENVU, false);
    expect(res.error).toContain("ADMIN_EMAIL");
    expect(updates).toHaveLength(0);
  });

  it("does not treat an unverified env-matching user as an env admin", async () => {
    db.users.find((u) => str(u._id) === ENVU)!.emailVerified = false;
    const res = await actions.setUserAdmin(ENVU, false);
    expect(res).toEqual({ success: true });
  });

  it("an unverified env-matching user does not satisfy the last-admin count filter", async () => {
    await actions.setUserAdmin(OTHER, false);
    const filter = lastCountFilter as Doc;
    expect(filter).not.toBeNull();
    const unverified = { _id: oid(ENVU), email: ENV_ADMIN_EMAIL, emailVerified: false };
    const missing = { _id: oid(ENVU), email: ENV_ADMIN_EMAIL };
    const verified = { _id: oid(ENVU), email: ENV_ADMIN_EMAIL.toUpperCase(), emailVerified: true };
    expect(matches(unverified, { $or: filter.$or })).toBe(false);
    expect(matches(missing, { $or: filter.$or })).toBe(false);
    expect(matches(verified, { $or: filter.$or })).toBe(true);
  });

  it("promotes a user, stamps updatedAt and revalidates the admin layout", async () => {
    const res = await actions.setUserAdmin(PLAIN, true);
    expect(res).toEqual({ success: true });
    expect(updates).toHaveLength(1);
    expect(updates[0].update.$set.isAdmin).toBe(true);
    expect(updates[0].update.$set.updatedAt).toBeInstanceOf(Date);
    expect(mockRevalidate).toHaveBeenCalledWith("/admin", "layout");
  });

  it("demotes another admin when someone else remains an admin", async () => {
    const res = await actions.setUserAdmin(OTHER, false);
    expect(res).toEqual({ success: true });
    expect(updates[0].update.$set.isAdmin).toBe(false);
    expect(mockRevalidate).toHaveBeenCalledWith("/admin", "layout");
  });

  it("granting admin to an existing admin is a successful no-op write", async () => {
    expect((await actions.setUserAdmin(OTHER, true)).success).toBe(true);
  });

  it("never puts an email in a returned error or a log call", async () => {
    mongoDown = true;
    sessionUserId = ME;
    const res = await actions.setUserAdmin(PLAIN, true);
    noSentinel(res);
    noSentinel(mockLogError.mock.calls.map((c) => c.slice(0, 1).concat(c.slice(2))));
  });
});

describe("getAllUsersForAdmin / getAdminStats", () => {
  it("returns empty / zeros for a non-admin", async () => {
    sessionUserId = PLAIN;
    expect(await actions.getAllUsersForAdmin()).toEqual([]);
    const stats = await actions.getAdminStats();
    expect(stats.totalUsers).toBe(0);
    expect(stats.recentUsers).toEqual([]);
  });

  it("sets isEnvAdmin only for the ADMIN_EMAIL user while isAdmin stays true", async () => {
    const users = await actions.getAllUsersForAdmin();
    const byId = Object.fromEntries(users.map((u) => [u._id, u]));
    expect(byId[ENVU].isEnvAdmin).toBe(true);
    expect(byId[ENVU].isAdmin).toBe(true);
    expect(byId[ME].isEnvAdmin).toBe(false);
    expect(byId[ME].isAdmin).toBe(true);
    expect(byId[PLAIN].isEnvAdmin).toBe(false);
    expect(byId[PLAIN].isAdmin).toBe(false);
  });

  it("also sets isEnvAdmin on recentUsers", async () => {
    const stats = await actions.getAdminStats();
    expect(stats.recentUsers.find((u) => u._id === ENVU)?.isEnvAdmin).toBe(true);
  });

  it("matches case-insensitively", async () => {
    process.env.ADMIN_EMAIL = ENV_ADMIN_EMAIL.toUpperCase();
    const users = await actions.getAllUsersForAdmin();
    expect(users.find((u) => u._id === ENVU)?.isEnvAdmin).toBe(true);
  });

  it("with ADMIN_EMAIL unset isEnvAdmin is false for everyone and DB admins keep isAdmin", async () => {
    delete process.env.ADMIN_EMAIL;
    const users = await actions.getAllUsersForAdmin();
    expect(users.every((u) => u.isEnvAdmin === false)).toBe(true);
    expect(users.find((u) => u._id === ME)?.isAdmin).toBe(true);
    expect(users.find((u) => u._id === ENVU)?.isAdmin).toBe(false);
    const stats = await actions.getAdminStats();
    expect(stats.recentUsers.every((u) => u.isEnvAdmin === false)).toBe(true);
  });

  it("an unverified env-matching user has isEnvAdmin false in both views", async () => {
    db.users.find((u) => str(u._id) === ENVU)!.emailVerified = false;
    const users = await actions.getAllUsersForAdmin();
    expect(users.find((u) => u._id === ENVU)).toMatchObject({ isEnvAdmin: false, isAdmin: false });
    const stats = await actions.getAdminStats();
    expect(stats.recentUsers.find((u) => u._id === ENVU)).toMatchObject({ isEnvAdmin: false, isAdmin: false });
  });

  it("does not log the sentinel email on a database failure", async () => {
    mongoDown = true;
    await actions.getAllUsersForAdmin();
    await actions.getAdminStats();
    noSentinel(mockLogError.mock.calls.map((c) => c.slice(0, 1).concat(c.slice(2))));
  });
});
