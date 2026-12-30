const mockWarn = jest.fn();
jest.mock("@/lib/logger", () => ({
  logger: { warn: (...a: unknown[]) => mockWarn(...a), info: jest.fn(), error: jest.fn() },
}));

import type { Db } from "mongodb";
import { ensureAppIndexes, __resetAppIndexesForTests, APP_INDEXES } from "../indexes";

type Call = { collection: string; keys: Record<string, number>; options: Record<string, unknown> | undefined };

function fakeDb(failOn?: (c: Call) => boolean) {
  const calls: Call[] = [];
  const db = {
    collection: (collection: string) => ({
      createIndex: async (keys: Record<string, number>, options?: Record<string, unknown>) => {
        const call = { collection, keys, options };
        calls.push(call);
        if (failOn?.(call)) throw new Error("E11000 secret-detail");
        return "ok";
      },
    }),
  } as unknown as Db;
  return { db, calls };
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetAppIndexesForTests();
});

describe("ensureAppIndexes", () => {
  it("creates the listed indexes once", async () => {
    const { db, calls } = fakeDb();
    await ensureAppIndexes(db);
    expect(calls).toHaveLength(APP_INDEXES.length);
    expect(calls.map((c) => `${c.collection}:${JSON.stringify(c.keys)}`)).toEqual(
      expect.arrayContaining([
        'users:{"email":1}',
        'interviewAnswerScores:{"userId":1,"createdAt":-1}',
        'interviewAnswerScores:{"userId":1,"topicKey":1}',
        'interviewAnswerScores:{"userId":1,"sessionId":1,"turnIndex":1}',
        'interviewSessions:{"userId":1,"createdAt":-1}',
        'topics:{"userId":1,"source":1,"cvKey":1}',
        'topics:{"userId":1,"subjectId":1}',
        'notes:{"userId":1}',
        'tasks:{"userId":1}',
        'tasks:{"createdBy":1}',
        'subjects:{"userId":1,"source":1}',
      ])
    );
    await ensureAppIndexes(db);
    expect(calls).toHaveLength(APP_INDEXES.length);
  });

  it("keeps the interviewAnswerScores session/turn index non-unique", async () => {
    const { db, calls } = fakeDb();
    await ensureAppIndexes(db);
    expect(
      calls.some((c) => c.collection === "interviewAnswerScores" && c.options && "unique" in c.options)
    ).toBe(false);
  });

  it("AC-5.5 keeps the users email index non-unique", () => {
    const index = APP_INDEXES.find((i) => i.collection === "users" && "email" in (i.keys as object));
    expect(index).toBeDefined();
    expect(index?.options ?? {}).not.toHaveProperty("unique");
  });

  it("creates unique reportCards indexes on slug and userId", async () => {
    const { db, calls } = fakeDb();
    await ensureAppIndexes(db);
    const rc = calls.filter((c) => c.collection === "reportCards");
    expect(rc.map((c) => JSON.stringify(c.keys)).sort()).toEqual(['{"slug":1}', '{"userId":1}']);
    expect(rc.every((c) => c.options?.unique === true)).toBe(true);
  });

  it("declares the daily practice indexes", async () => {
    const { db, calls } = fakeDb();
    await ensureAppIndexes(db);
    const find = (c: string) => calls.filter((x) => x.collection === c);
    const dp = find("dailyPractice");
    expect(dp.map((c) => JSON.stringify(c.keys))).toEqual(['{"userId":1,"day":1}']);
    expect(dp[0].options?.unique).toBe(true);
    expect(find("dailyPracticeStreaks").map((c) => JSON.stringify(c.keys))).toEqual(['{"lastDay":1}']);
    const rem = find("dailyPracticeReminders");
    const dedupe = rem.find((c) => JSON.stringify(c.keys) === '{"userId":1,"day":1}');
    expect(dedupe?.options?.unique).toBe(true);
    expect(rem.find((c) => JSON.stringify(c.keys) === '{"createdAt":1}')?.options?.expireAfterSeconds).toBe(2592000);
  });

  it("logs a failure without throwing, still attempts the rest, and retries later", async () => {
    let failing = true;
    const { db, calls } = fakeDb((c) => failing && c.collection === "notes");
    await expect(ensureAppIndexes(db)).resolves.toBeUndefined();
    expect(calls).toHaveLength(APP_INDEXES.length);
    expect(mockWarn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockWarn.mock.calls)).not.toContain("secret-detail");
    failing = false;
    await ensureAppIndexes(db);
    expect(calls.length).toBeGreaterThan(APP_INDEXES.length);
  });

  it("does not touch indexes owned by other stores", async () => {
    const { db, calls } = fakeDb();
    await ensureAppIndexes(db);
    const names = new Set(calls.map((c) => c.collection));
    for (const n of ["ai_usage", "auth_rate_limits", "invites"]) expect(names.has(n)).toBe(false);
  });
});
