/** @jest-environment node */
export {};
const ME = "0000000000000000000000b1";

const mockWarn = jest.fn();
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: (...a: unknown[]) => mockWarn(...a), error: jest.fn() },
}));
jest.mock("@/lib/auth", () => ({
  auth: async () => ({ user: { id: "0000000000000000000000b1" } }),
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
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: jest.fn(),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));

let me: Record<string, unknown> | null;
let dbAdminCount = 0;
const countDocuments = jest.fn(async () => dbAdminCount);
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({
      db: () => ({ collection: () => ({ findOne: async () => me, countDocuments: (...a: unknown[]) => (countDocuments as any)(...a) }) }),
    }),
  },
}));

type Actions = typeof import("../actions");
const original = process.env.ADMIN_EMAIL;
const setUser = (u: Record<string, unknown> | null) => {
  me = u;
};
function load(): Actions {
  let mod!: Actions;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require("../actions");
  });
  return mod;
}

let actions: Actions;
beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.ADMIN_EMAIL;
  dbAdminCount = 0;
  actions = load();
});
afterEach(() => {
  if (original === undefined) delete process.env.ADMIN_EMAIL;
  else process.env.ADMIN_EMAIL = original;
});

describe("isCurrentUserAdmin with ADMIN_EMAIL", () => {
  it("unset env: a verified admin@example.com user is NOT admin", async () => {
    setUser({ email: "admin@example.com", emailVerified: true });
    expect(await actions.isCurrentUserAdmin()).toBe(false);
  });

  it("single address and list, mixed-case stored email", async () => {
    process.env.ADMIN_EMAIL = " A@x.com , b@y.com ";
    setUser({ email: "a@x.com", emailVerified: true });
    expect(await actions.isCurrentUserAdmin()).toBe(true);
    setUser({ email: "B@Y.com", emailVerified: true });
    expect(await actions.isCurrentUserAdmin()).toBe(true);
    setUser({ email: "c@z.com", emailVerified: true });
    expect(await actions.isCurrentUserAdmin()).toBe(false);
  });

  it("reads env lazily between calls", async () => {
    setUser({ email: "a@x.com", emailVerified: true });
    expect(await actions.isCurrentUserAdmin()).toBe(false);
    process.env.ADMIN_EMAIL = "a@x.com";
    expect(await actions.isCurrentUserAdmin()).toBe(true);
  });

  it("DB admin is admin with env unset, even when unverified", async () => {
    setUser({ email: "d@x.com", isAdmin: true });
    expect(await actions.isCurrentUserAdmin()).toBe(true);
  });

  it.each([
    ["false", false],
    ["missing", undefined],
    ['string "true"', "true"],
  ])("unverified variant (%s) is not admin", async (_n, v) => {
    process.env.ADMIN_EMAIL = "a@x.com";
    setUser({ email: "a@x.com", emailVerified: v });
    expect(await actions.isCurrentUserAdmin()).toBe(false);
  });

  it("verified true is admin", async () => {
    process.env.ADMIN_EMAIL = "a@x.com";
    setUser({ email: "a@x.com", emailVerified: true });
    expect(await actions.isCurrentUserAdmin()).toBe(true);
  });

  it("a Google-shaped user is admin", async () => {
    process.env.ADMIN_EMAIL = "a@x.com";
    setUser({ email: "a@x.com", provider: "google", providerId: "pid", emailVerified: true, emailVerifiedAt: new Date() });
    expect(await actions.isCurrentUserAdmin()).toBe(true);
  });
});

describe("no-admin warning", () => {
  it("warns once per process when env is empty and no DB admin exists", async () => {
    setUser({ email: "a@x.com", emailVerified: true });
    await actions.isCurrentUserAdmin();
    await actions.isCurrentUserAdmin();
    expect(mockWarn).toHaveBeenCalledTimes(1);
    expect(countDocuments).toHaveBeenCalledTimes(1);
    expect(countDocuments).toHaveBeenCalledWith({ isAdmin: true });
    expect(JSON.stringify(mockWarn.mock.calls)).not.toContain("@");
  });

  it("does not warn when a DB admin exists", async () => {
    dbAdminCount = 1;
    setUser({ email: "a@x.com" });
    await actions.isCurrentUserAdmin();
    expect(mockWarn).not.toHaveBeenCalled();
  });

  it("does not warn when the env list is set", async () => {
    process.env.ADMIN_EMAIL = "boss@x.com";
    setUser({ email: "a@x.com" });
    await actions.isCurrentUserAdmin();
    expect(countDocuments).not.toHaveBeenCalled();
    expect(mockWarn).not.toHaveBeenCalled();
  });

  it("swallows count failures", async () => {
    countDocuments.mockRejectedValueOnce(new Error("boom"));
    setUser({ email: "a@x.com" });
    await expect(actions.isCurrentUserAdmin()).resolves.toBe(false);
  });

  it("no log output contains an email address", async () => {
    const spies = (["log", "warn", "error"] as const).map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
    setUser({ email: "admin@example.com", emailVerified: true });
    await actions.isCurrentUserAdmin();
    await actions.isCurrentUserAdmin();
    const out = JSON.stringify([...spies.flatMap((s) => s.mock.calls), ...mockWarn.mock.calls, ...mockLogError.mock.calls]);
    expect(out).not.toContain("@");
    spies.forEach((s) => s.mockRestore());
  });
});
