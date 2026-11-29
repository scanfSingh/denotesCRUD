import { ensureInviteIndexes, __resetInviteIndexesForTests } from "../indexes";

const mockWarn = jest.fn();
jest.mock("@/lib/logger", () => ({ logger: { warn: (...a: unknown[]) => mockWarn(...a) } }));

function fakeDb(fail = false) {
  const createIndex = jest.fn(async () => {
    if (fail) throw new Error("boom user@example.com");
    return "ok";
  });
  return { db: { collection: jest.fn(() => ({ createIndex })) } as any, createIndex };
}

beforeEach(() => {
  __resetInviteIndexesForTests();
  jest.clearAllMocks();
});

it("creates the five indexes with the expected options", async () => {
  const { db, createIndex } = fakeDb();
  await ensureInviteIndexes(db);
  expect(createIndex).toHaveBeenCalledTimes(5);
  const calls = createIndex.mock.calls as unknown as [Record<string, number>, Record<string, unknown>?][];
  expect(calls[0]).toEqual([{ tokenHash: 1 }, { unique: true }]);
  expect(calls[1][0]).toEqual({ inviterId: 1, inviteeEmailHash: 1 });
  expect(calls[1][1]).toEqual({ unique: true, partialFilterExpression: { type: "email", status: "pending" } });
  expect(calls[2][0]).toEqual({ inviterId: 1, createdAt: -1 });
  expect(calls[3][0]).toEqual({ inviteeEmailHash: 1, status: 1 });
  expect(calls[4]).toEqual([{ purgeAt: 1 }, { expireAfterSeconds: 0 }]);
});

it("is memoised per process", async () => {
  const { db, createIndex } = fakeDb();
  await ensureInviteIndexes(db);
  await ensureInviteIndexes(db);
  expect(createIndex).toHaveBeenCalledTimes(5);
});

it("swallows failures and logs by scope only", async () => {
  const { db } = fakeDb(true);
  await expect(ensureInviteIndexes(db)).resolves.toBeUndefined();
  expect(mockWarn).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(mockWarn.mock.calls)).not.toContain("example.com");
  expect(mockWarn.mock.calls[0][0]).toBe("lib/invites/indexes");
});
