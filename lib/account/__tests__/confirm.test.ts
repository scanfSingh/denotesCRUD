/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("next/headers", () => ({ headers: async () => ({}) }));
let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));
const mockSend = jest.fn();
const mockConfigured = jest.fn();
jest.mock("@/lib/email", () => ({
  isEmailConfigured: () => mockConfigured(),
  sendAccountDeletionCodeEmail: (...a: unknown[]) => mockSend(...a),
}));
const mockCompare = jest.fn();
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: (...a: unknown[]) => mockCompare(...a) } }));
const mockReset = jest.fn();
jest.mock("@/lib/rag/vectorStore", () => ({ resetVectorStore: () => mockReset(), userNamespace: (id: string) => `user:${id}` }));
jest.mock("@/lib/rag/config", () => ({ ragConfig: { upstash: { url: "u", token: "t" } } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { resetAuthRateLimitForTests } from "@/lib/security/authRateLimit";
import { A, A_EMAIL, A_NAME, B, C, snapshot, twoUsers } from "../__testutils__/twoUsers";
import { confirmDeletion, getDeletionInfo, sendDeletionCode } from "../confirm";

const saved = { ...process.env };
let clock: Date;
const now = () => clock;
const user = (hex = A) => fake.data.users.find((u) => String(u._id) === hex)!;
/** The data without the counters that every try adds. */
const state = () => snapshot({ ...fake.data, auth_rate_limits: [] });
const lastCode = () => mockSend.mock.calls[mockSend.mock.calls.length - 1][1] as string;
const otherCode = (code: string) => (code === "123456" ? "654321" : "123456");
const refused = (...errors: string[]) => ({ status: "refused", errors });
const remove = (input: unknown) => confirmDeletion(A, input, now);

function setup(kind: "password" | "google" = "password") {
  fake = createFakeDb(twoUsers(), { strictIds: true });
  if (kind === "google") delete user().password;
}

let logs: string[];
beforeEach(() => {
  jest.resetAllMocks();
  resetAuthRateLimitForTests();
  process.env.INVITE_TOKEN_SECRET = "test-only-invite-secret";
  process.env.AUTH_SECRET = "test-only-auth-secret-0123456789abcdef";
  delete process.env.ADMIN_EMAIL;
  process.env.LOG_LEVEL = "debug";
  clock = new Date("2026-03-01T10:00:00Z");
  mockConnect.mockImplementation(async () => ({ db: () => fake.db }));
  mockConfigured.mockReturnValue(true);
  mockSend.mockResolvedValue(true);
  mockCompare.mockImplementation(async (given: string, stored: string) => given === "right" && stored === "stored-hash");
  logs = [];
  for (const m of ["log", "warn", "error"] as const) jest.spyOn(console, m).mockImplementation((...line: unknown[]) => void logs.push(String(line[0])));
});
afterEach(() => {
  const text = logs.join("\n");
  for (const secret of [A_EMAIL, A_NAME, "secret error text", ...mockSend.mock.calls.map((c) => c[1])]) {
    expect(text).not.toContain(secret);
  }
  jest.restoreAllMocks();
});
afterAll(() => {
  process.env = saved;
});

describe("what the page shows", () => {
  it("counts only A's own tasks that are assigned to somebody else", async () => {
    setup();
    expect(await getDeletionInfo(A)).toEqual({
      status: "ready", proof: "password", email: A_EMAIL, emailAvailable: true, tasksAssignedToOthers: 1, lastAdmin: false,
    });
    const own = { userId: new ObjectId(A), createdBy: new ObjectId(A) };
    fake.data.tasks.push(
      { _id: new ObjectId(), ...own, assignedTo: new ObjectId(A) },
      { _id: new ObjectId(), ...own, assignedTo: null },
      { _id: new ObjectId(), userId: new ObjectId(A), assignedTo: new ObjectId(C) } // older record
    );
    expect(await getDeletionInfo(A)).toMatchObject({ tasksAssignedToOthers: 2 });
    fake.data.tasks = [];
    expect(await getDeletionInfo(A)).toMatchObject({ tasksAssignedToOthers: 0 });
  });

  it("names the proof, missing mail and the last admin", async () => {
    setup("google");
    user().isAdmin = true;
    mockConfigured.mockReturnValue(false);
    expect(await getDeletionInfo(A)).toMatchObject({ proof: "code", emailAvailable: false, lastAdmin: true });
  });

  it("is an error when the data cannot be read, and signed out for a missing or marked account", async () => {
    setup();
    fake.state.failOn = (o) => o.collection === "tasks";
    expect(await getDeletionInfo(A)).toEqual({ status: "error" });
    fake.state.failOn = null;
    expect(await getDeletionInfo("d".repeat(24))).toEqual({ status: "signed-out" });
    user().deletingAt = clock;
    expect(await getDeletionInfo(A)).toEqual({ status: "signed-out" });
  });
});

describe("the word", () => {
  it.each([undefined, "", "delete", "DELET", 5, {}])("refuses %p and changes nothing", async (word) => {
    setup();
    const before = snapshot(fake.data);
    expect(await remove({ word, password: "right" })).toEqual(refused("word"));
    expect(snapshot(fake.data)).toEqual(before);
    expect(mockCompare).not.toHaveBeenCalled();
  });

  it("accepts spaces around it, and reports it together with an empty proof", async () => {
    setup();
    expect(await remove({ word: "x" })).toEqual(refused("word", "password-empty"));
    expect(await remove(null)).toEqual(refused("word", "password-empty"));
    expect(await remove({ word: " DELETE ", password: "right" })).toEqual({ status: "done" });
  });
});

describe("password", () => {
  it.each([undefined, "", 5, {}, ["right"]])("refuses %p as empty", async (password) => {
    setup();
    expect(await remove({ word: "DELETE", password, code: "123456" })).toEqual(refused("password-empty"));
  });

  it("refuses a wrong one, and the sixth try without comparing, and changes nothing", async () => {
    setup();
    const before = state();
    for (let i = 0; i < 5; i++) expect(await remove({ word: "DELETE", password: "wrong" })).toEqual(refused("password-wrong"));
    expect(await remove({ word: "DELETE", password: "right" })).toEqual(refused("password-limited"));
    expect(mockCompare).toHaveBeenCalledTimes(5);
    expect(state()).toEqual(before);
  });

  it("refuses when the tries cannot be counted", async () => {
    setup();
    fake.state.failOn = (o) => o.collection === "auth_rate_limits";
    expect(await remove({ word: "DELETE", password: "right" })).toEqual(refused("password-limited"));
    expect(mockCompare).not.toHaveBeenCalled();
  });

  it("is asked for on an account that also signs in with Google, which gets no code", async () => {
    setup();
    user().provider = "google";
    expect(await sendDeletionCode(A, now)).toEqual({ status: "failed" });
    expect(mockSend).not.toHaveBeenCalled();
    expect(await remove({ word: "DELETE", password: "right" })).toEqual({ status: "done" });
    expect(user()).toBeUndefined();
    expect(user(B)).toBeDefined();
  });
});

describe("emailed code", () => {
  const send = () => sendDeletionCode(A, now);

  it("goes to the stored address, is stored unreadable, and works once", async () => {
    setup("google");
    expect(await send()).toEqual({ status: "sent" });
    expect(mockSend.mock.calls).toEqual([[A_EMAIL, expect.stringMatching(/^\d{6}$/)]]);
    expect(user().deletionCode).toEqual({
      hash: expect.stringMatching(/^[0-9a-f]{64}$/), attempts: 0, expiresAt: new Date(clock.getTime() + 15 * 60_000),
    });
    expect(JSON.stringify(user())).not.toContain(lastCode());
    expect(await remove({ word: "DELETE", code: ` ${lastCode()} ` })).toEqual({ status: "done" });
    expect(user()).toBeUndefined();
  });

  it("refuses missing, empty, wrong, replaced and expired codes", async () => {
    setup("google");
    expect(await remove({ word: "DELETE" })).toEqual(refused("code-none"));
    expect(await remove({ word: "DELETE", code: "123456" })).toEqual(refused("code-none"));
    await send();
    const first = lastCode();
    expect(await remove({ word: "DELETE", code: 123456 })).toEqual(refused("code-empty"));
    expect(await remove({ word: "DELETE", code: otherCode(first) })).toEqual(refused("code-wrong"));
    do await sendDeletionCode(A, now); while (lastCode() === first);
    expect(await remove({ word: "DELETE", code: first })).toEqual(refused("code-wrong"));
    clock = new Date(clock.getTime() + 15 * 60_000);
    expect(await remove({ word: "DELETE", code: lastCode() })).toEqual(refused("code-expired"));
    expect(user().deletingAt).toBeUndefined();
  });

  it("counts every try, also at the same moment, and refuses the right code after five", async () => {
    setup("google");
    await send();
    const wrong = { word: "DELETE", code: otherCode(lastCode()) };
    await Promise.all([remove(wrong), remove(wrong)]);
    expect(user().deletionCode.attempts).toBe(2);
    await remove(wrong);
    await remove(wrong);
    expect(await remove(wrong)).toEqual(refused("code-tries"));
    expect(await remove({ word: "DELETE", code: lastCode() })).toEqual(refused("code-tries"));
    expect(user().deletionCode.attempts).toBe(5);
    expect(user().deletingAt).toBeUndefined();
  });

  it("sends at most three an hour", async () => {
    setup("google");
    for (let i = 0; i < 3; i++) expect(await send()).toEqual({ status: "sent" });
    expect(await send()).toEqual({ status: "limited" });
    expect(mockSend).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["not configured", () => mockConfigured.mockReturnValue(false), "not-configured"],
    ["refused by the mailer", () => mockSend.mockResolvedValue(false), "failed"],
    ["failing mailer", () => mockSend.mockRejectedValue(new Error(`secret error text ${A_EMAIL}`)), "failed"],
  ])("%s: no new code, and the earlier one still works", async (_n, breakIt, status) => {
    setup("google");
    await send();
    const code = lastCode();
    const before = user().deletionCode;
    breakIt();
    expect(await send()).toEqual({ status });
    expect(user().deletionCode).toEqual(before);
    expect(fake.data.auth_rate_limits.find((r) => /account-delete:code/.test(r.key))!.count).toBe(status === "failed" ? 2 : 1);
    expect(await remove({ word: "DELETE", code })).toEqual({ status: "done" });
  });

  it("is not sent to an account that is being deleted", async () => {
    setup("google");
    user().deletingAt = clock;
    expect(await send()).toEqual({ status: "signed-out" });
    expect(mockSend).not.toHaveBeenCalled();
  });
});

describe("last admin", () => {
  it.each([
    ["the stored flag", () => { user().isAdmin = true; }],
    ["a verified ADMIN_EMAIL address", () => { process.env.ADMIN_EMAIL = A_EMAIL.toLowerCase(); }],
  ])("is refused before the proof: %s", async (_n, make) => {
    setup();
    make();
    process.env.ADMIN_EMAIL = `${process.env.ADMIN_EMAIL ?? ""},carol@example.com`;
    user(B).isAdmin = true;
    user(B).deletingAt = clock;
    user(C).emailVerified = false;
    const before = snapshot(fake.data);
    expect(await remove({ word: "DELETE", password: "right" })).toEqual(refused("last-admin"));
    expect(snapshot(fake.data)).toEqual(before);
    user(C).emailVerified = true;
    expect(await remove({ word: "DELETE", password: "right" })).toEqual({ status: "done" });
  });

  it("does not hold back somebody who is not an admin", async () => {
    setup();
    expect(await remove({ word: "DELETE", password: "right" })).toEqual({ status: "done" });
  });

  it("two admins at the same moment are not both removed", async () => {
    setup();
    user().isAdmin = true;
    user(B).isAdmin = true;
    await Promise.all([A, B].map((id) => confirmDeletion(id, { word: "DELETE", password: "right" }, now)));
    expect(fake.data.users.filter((u) => u.isAdmin && !u.deletingAt).length).toBeGreaterThan(0);
  });
});

describe("result", () => {
  const input = { word: "DELETE", password: "right" };

  it("is failed before the mark and changes nothing", async () => {
    setup();
    const before = state();
    fake.state.failOn = (o) => o.collection === "users" && o.method === "updateOne";
    expect(await remove(input)).toEqual(refused("failed"));
    mockConnect.mockRejectedValue(new Error("secret error text"));
    expect(await remove(input)).toEqual(refused("failed"));
    expect(state()).toEqual(before);
  });

  it("is unfinished after the mark; asking again resumes without a proof", async () => {
    setup();
    fake.state.failOn = (o) => o.collection === "notes";
    expect(await remove(input)).toEqual({ status: "unfinished" });
    expect(user().deletingAt).toEqual(clock);
    fake.state.failOn = null;
    expect(await remove({})).toEqual({ status: "done" });
    expect(await remove({})).toEqual({ status: "done" });
    expect(user()).toBeUndefined();
  });

  it("is pending when the search index fails", async () => {
    setup();
    mockReset.mockRejectedValue(new Error("secret error text"));
    expect(await remove(input)).toEqual({ status: "pending" });
    expect(user()).toBeUndefined();
  });

  it("refuses an id that is not complete", async () => {
    setup();
    const before = snapshot(fake.data);
    for (const id of ["", "x", undefined]) {
      expect(await confirmDeletion(id as string, input, now)).toEqual(refused("failed"));
    }
    expect(snapshot(fake.data)).toEqual(before);
  });
});
