/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("next/headers", () => ({ headers: async () => ({}) }));
let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));
const mockReset = jest.fn();
jest.mock("@/lib/rag/vectorStore", () => ({
  resetVectorStore: (...a: unknown[]) => mockReset(...a),
  userNamespace: (id: string) => `user:${id}`,
}));
jest.mock("@/lib/rag/config", () => ({ ragConfig: { upstash: {} } }));

import { ObjectId } from "mongodb";
import { createFakeDb, type Op } from "@/lib/invites/__testutils__/fakeDb";
import { A, A_EMAIL, A_NAME, A_TEXT, B, exact, expectedChanges, ownedByA, snapshot, twoUsers } from "../__testutils__/twoUsers";
import { ragConfig } from "@/lib/rag/config";
import { DATA_STEPS } from "../dataMap";
import { LATE_SWEEP_MS, continueDeletion, runPendingDeletions } from "../deletion";

const upstash = ragConfig.upstash as { url?: string; token?: string };
const saved = { ...process.env };
const START = new Date("2026-03-01T10:00:00Z");
let clock = START;
const now = () => clock;
const id = new ObjectId(A);
const later = (ms: number) => { clock = new Date(clock.getTime() + ms); };
const findUser = (hex: string) => fake.data.users.find((u) => String(u._id) === hex);

function start(change: (seed: Record<string, any[]>) => void = () => {}) {
  const seed = twoUsers();
  seed.users.find((u) => String(u._id) === A)!.deletingAt = START;
  change(seed);
  fake = createFakeDb(seed, { strictIds: true });
  return seed;
}
/** The data as it must be after a finished run, without the deletion record. */
function finished(seed: Record<string, any[]>) {
  const out: Record<string, string> = { ...snapshot(seed), ...expectedChanges(seed) };
  for (const key of ownedByA(seed)) delete out[key];
  return out;
}
const state = () => snapshot({ ...fake.data, accountDeletions: [] });
const record = () => fake.data.accountDeletions?.[0];

let logs: string[];
beforeEach(() => {
  jest.resetAllMocks();
  process.env.INVITE_TOKEN_SECRET = "test-only-invite-secret";
  delete process.env.ADMIN_EMAIL;
  process.env.LOG_LEVEL = "debug";
  clock = START;
  upstash.url = "https://index.example";
  upstash.token = "t";
  mockConnect.mockImplementation(async () => ({ db: () => fake.db }));
  logs = [];
  for (const m of ["log", "warn", "error"] as const) jest.spyOn(console, m).mockImplementation((...line: unknown[]) => void logs.push(String(line[0])));
});
afterEach(() => {
  const text = logs.join("\n");
  for (const secret of [A_EMAIL, A_NAME, A_TEXT, "secret error text"]) expect(text).not.toContain(secret);
  jest.restoreAllMocks();
});
afterAll(() => {
  process.env = saved;
});

it("removes everything, the account record last, and keeps only a record without personal data", async () => {
  const seed = start();
  expect(await continueDeletion(id, now)).toBe("done");
  expect(state()).toEqual(finished(seed));
  expect(record()).toEqual({ _id: id, startedAt: START, lastTriedAt: START, accountRemovedAt: START });
  expect(mockReset.mock.calls).toEqual([[`user:${A}`]]);
  const writes = fake.ops.filter((o) => /delete/.test(o.method)).map((o) => o.collection);
  expect(writes[0]).toBe("reportCards");
  expect(writes[writes.length - 1]).toBe("users");
  expect(logs.length).toBeGreaterThan(0);
});

it("answers done and writes nothing for an id without account and record", async () => {
  const seed = start();
  expect(await continueDeletion(new ObjectId("d".repeat(24)), now)).toBe("done");
  expect(snapshot(fake.data)).toEqual(snapshot(seed));
  expect(mockReset).not.toHaveBeenCalled();
});

it.each([undefined, null, "", "not-an-id"])("does nothing for the id %p", async (bad) => {
  const seed = start();
  expect(await continueDeletion(bad as unknown as ObjectId, now)).toBe("unfinished");
  expect(snapshot(fake.data)).toEqual(snapshot(seed));
  expect(mockReset).not.toHaveBeenCalled();
});

it.each([["without a record", false], ["with a record", true]])("never touches an account that is not marked, %s", async (_n, withRecord) => {
  const seed = twoUsers();
  if (withRecord) {
    seed.accountDeletions = [{ _id: new ObjectId(B), startedAt: START, lastTriedAt: START }];
    seed.users.find((u) => String(u._id) === B)!.deletionCheckedAt = START;
  }
  fake = createFakeDb(seed, { strictIds: true });
  expect(await continueDeletion(new ObjectId(B), now)).toBe("last-admin");
  await runPendingDeletions({ now });
  expect(snapshot(fake.data)).toEqual(snapshot(seed));
  expect(mockReset).not.toHaveBeenCalled();
});

describe("stopped and repeated runs", () => {
  /** Every database write of an undisturbed run. */
  async function writesOfOneRun(): Promise<Op[]> {
    start();
    await continueDeletion(id, now);
    return fake.ops.filter((o) => !o.method.startsWith("find") && o.method !== "countDocuments");
  }

  it("a failure at any write is finished by the next run", async () => {
    const total = (await writesOfOneRun()).length;
    expect(total).toBeGreaterThan(DATA_STEPS.length);
    for (let stopAt = 0; stopAt < total; stopAt++) {
      const seed = start();
      let seen = 0;
      fake.state.failOn = (o) => !o.method.startsWith("find") && o.method !== "countDocuments" && seen++ === stopAt;
      const first = await continueDeletion(id, now);
      fake.state.failOn = null;
      expect(first).toBe("unfinished");
      expect(findUser(B)).toBeDefined();
      await runPendingDeletions({ now });
      expect(state()).toEqual(finished(seed));
      expect(record()).toMatchObject({ accountRemovedAt: START });
    }
  });

  it("two runs at once end like one", async () => {
    const seed = start();
    expect(await Promise.all([continueDeletion(id, now), continueDeletion(id, now)])).toEqual(["done", "done"]);
    expect(state()).toEqual(finished(seed));
    expect(fake.data.accountDeletions).toHaveLength(1);
  });

  it("a repeated run changes nothing and gives the same answer", async () => {
    const seed = start();
    await continueDeletion(id, now);
    expect(await continueDeletion(id, now)).toBe("done");
    expect(state()).toEqual(finished(seed));
  });

  it("a failing database is unfinished, not an exception", async () => {
    start();
    mockConnect.mockRejectedValue(new Error(`secret error text ${A_EMAIL}`));
    expect(await continueDeletion(id, now)).toBe("unfinished");
    await expect(runPendingDeletions({ now })).resolves.toBeUndefined();
  });
});

describe("last admin after the mark", () => {
  const admin = (seed: Record<string, any[]>, hex: string) => {
    const user = seed.users.find((u) => String(u._id) === hex)!;
    user.isAdmin = true;
    return user;
  };

  it("removes the mark and nothing else when no other admin is left", async () => {
    const seed = start((s) => { admin(s, A); admin(s, B).deletingAt = START; });
    expect(await continueDeletion(id, now)).toBe("last-admin");
    delete seed.users.find((u) => String(u._id) === A)!.deletingAt;
    expect(snapshot(fake.data)).toEqual(snapshot(seed));
  });

  it("goes on when another admin remains, and does not ask again after that", async () => {
    start((s) => { admin(s, A); admin(s, B); });
    fake.state.failOn = (o) => o.collection === "reportCards";
    expect(await continueDeletion(id, now)).toBe("unfinished");
    fake.state.failOn = null;
    findUser(B)!.isAdmin = false;
    expect(await continueDeletion(id, now)).toBe("done");
    expect(findUser(A)).toBeUndefined();
  });

  it("a run that finds no other admin cannot reopen an account another run has started to remove", async () => {
    start((s) => { admin(s, A); });
    const collection = fake.db.collection;
    fake.db.collection = (name: string) => ({
      ...collection(name),
      countDocuments: async () => {
        // Another run decided between this run's read and its count.
        findUser(A)!.deletionCheckedAt = START;
        return 0;
      },
    });
    expect(await continueDeletion(id, now)).toBe("done");
    expect(findUser(A)).toBeUndefined();
  });
});

describe("search index", () => {
  it("a failure is pending, frees the address, and is retried until it works", async () => {
    const seed = start();
    mockReset.mockRejectedValue(new Error(`secret error text ${A_TEXT}`));
    expect(await continueDeletion(id, now)).toBe("pending");
    expect(state()).toEqual(finished(seed));
    expect(record()).toMatchObject({ outsidePending: true, accountRemovedAt: START });

    later(LATE_SWEEP_MS);
    await runPendingDeletions({ now });
    expect(record()).toMatchObject({ outsidePending: true });

    mockReset.mockResolvedValue(undefined);
    later(1);
    await runPendingDeletions({ now });
    expect(fake.data.accountDeletions).toEqual([]);
  });

  it("is done when the index is not configured", async () => {
    start();
    delete upstash.url;
    expect(await continueDeletion(id, now)).toBe("done");
    expect(mockReset).not.toHaveBeenCalled();
  });
});

describe("late sweep", () => {
  const lateWrites = () => {
    fake.data.notes.push({ _id: new ObjectId(), userId: id, content: A_TEXT });
    fake.data.dailyPracticeStreaks.push({ _id: id, current: 1 });
    fake.data.ai_usage.push({ _id: new ObjectId(), userId: A, count: 1 });
  };

  it("waits 15 minutes, then removes what was written late, the index and the record", async () => {
    const seed = start();
    await continueDeletion(id, now);
    lateWrites();
    later(LATE_SWEEP_MS - 1);
    await runPendingDeletions({ now });
    expect(state()).not.toEqual(finished(seed));
    expect(mockReset).toHaveBeenCalledTimes(1);
    later(1);
    await runPendingDeletions({ now });
    expect(state()).toEqual(finished(seed));
    expect(mockReset).toHaveBeenCalledTimes(2);
    expect(fake.data.accountDeletions).toEqual([]);
    expect(Object.values(fake.data).flat().map(exact).join()).not.toContain(A);
  });

  it("leaves a new account with the same address alone, also its invites", async () => {
    start();
    await continueDeletion(id, now);
    const newId = new ObjectId("e".repeat(24));
    fake.data.users.push({ _id: newId, email: A_EMAIL, name: A_NAME });
    fake.data.topics.push({ _id: new ObjectId(), userId: newId, title: "new" });
    const { hmacEmail } = await import("@/lib/invites/token");
    fake.data.invites.push({ _id: new ObjectId(), type: "email", status: "pending", inviterId: new ObjectId(B), inviteeEmailHash: hmacEmail(A_EMAIL) });
    const before = state();
    later(LATE_SWEEP_MS);
    await runPendingDeletions({ now });
    expect(state()).toEqual(before);
    expect(fake.data.accountDeletions).toEqual([]);
  });
});

describe("daily job", () => {
  it("an error in one deletion does not stop the next", async () => {
    start((s) => { s.users.find((u) => String(u._id) === B)!.deletingAt = new Date(START.getTime() + 1); });
    fake.state.failOn = (o) => o.collection === "notes" && String(o.filter?.userId) === A;
    await runPendingDeletions({ now });
    expect(findUser(A)).toBeDefined();
    expect(findUser(B)).toBeUndefined();
  });

  it("starts no new deletion once its time is used", async () => {
    start((s) => { s.users.find((u) => String(u._id) === B)!.deletingAt = new Date(START.getTime() + 1); });
    mockReset.mockImplementation(async () => later(10));
    await runPendingDeletions({ now, budgetMs: 10 });
    expect(findUser(A)).toBeUndefined();
    expect(findUser(B)).toBeDefined();
  });
});
