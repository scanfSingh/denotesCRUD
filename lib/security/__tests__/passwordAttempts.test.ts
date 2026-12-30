/** @jest-environment node */
const mockWarn = jest.fn();
jest.mock("@/lib/logger", () => ({ logger: { warn: (...a: unknown[]) => mockWarn(...a) } }));
let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));

import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { addressKey, sha256Hex } from "../addressKey";
import { resetAuthRateLimitForTests } from "../authRateLimit";
import { allowPasswordAttempt, passwordAccepted, PASSWORD_LIMITS, resetPasswordAttemptsForTests } from "../passwordAttempts";

const EMAIL = "ana@example.com";
const USER = "a".repeat(24);
const IP = "203.0.113.7";
const NOW = new Date("2026-12-20T10:00:00Z");
const DAY = 24 * 60 * 60_000;
const signin = (address = EMAIL) => ({ kind: "signin" as const, address });
const profile = { kind: "profile" as const, userId: USER, address: EMAIL };

const sourceKey = `pw:signin:source:${addressKey(EMAIL)}:${sha256Hex(IP)}`;
const totalKey = `pw:signin:total:${addressKey(EMAIL)}`;
const knownKey = `pw:known:${addressKey(EMAIL)}:${sha256Hex(IP)}`;
const stored = () => fake.data.auth_rate_limits ?? [];
const row = (key: string) => stored().find((d) => d._id === key);

/** Results of `n` attempts, one after the other. */
async function attempts(n: number, check: Parameters<typeof allowPasswordAttempt>[0] = signin(), ip: string | null = IP) {
  const results: boolean[] = [];
  for (let i = 0; i < n; i += 1) results.push(await allowPasswordAttempt(check, ip));
  return results;
}
async function reachTotal() {
  for (let i = 1; i <= 10; i += 1) expect(await attempts(10, signin(), `198.51.100.${i}`)).not.toContain(false);
}
const failWrites = () => {
  fake.state.failOn = (op) => op.method !== "findOne";
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers({ now: NOW });
  fake = createFakeDb();
  mockConnect.mockImplementation(async () => ({ db: () => fake.db }));
  resetAuthRateLimitForTests();
  resetPasswordAttemptsForTests();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("limit per source", () => {
  it("AC-1.1 allows 10, refuses the 11th, and allows another source", async () => {
    expect(await attempts(11)).toEqual([...Array(10).fill(true), false]);
    expect(await allowPasswordAttempt(signin(), "203.0.113.8")).toBe(true);
  });

  it("AC-1.1 counts spellings that differ in case together", async () => {
    await attempts(10);
    expect(await allowPasswordAttempt(signin("Ana@Example.COM"), IP)).toBe(false);
  });

  it("AC-1.1 starts again after 15 minutes", async () => {
    await attempts(11);
    jest.setSystemTime(NOW.getTime() + PASSWORD_LIMITS.windowMs);
    expect(await allowPasswordAttempt(signin(), IP)).toBe(true);
    expect(row(sourceKey)).toMatchObject({ count: 1 });
  });

  it("AC-1.3 leaves the total unchanged when the source is refused", async () => {
    await attempts(12);
    expect(row(totalKey)).toMatchObject({ count: 10 });
  });

  it("AC-1.4 counts attempts made at the same moment", async () => {
    const results = await Promise.all(Array.from({ length: 11 }, () => allowPasswordAttempt(signin(), IP)));
    expect(results.filter(Boolean)).toHaveLength(10);
  });
});

describe("limit for all sources", () => {
  it("AC-1.2 refuses the 101st attempt", async () => {
    await reachTotal();
    expect(await allowPasswordAttempt(signin(), IP)).toBe(false);
  });

  it("AC-1.2 keeps a known source usable within its own limit", async () => {
    await passwordAccepted({ userId: USER, address: EMAIL }, IP);
    await reachTotal();
    expect(await attempts(11)).toEqual([...Array(10).fill(true), false]);
    expect(row(totalKey)).toMatchObject({ count: 100 });
  });

  it("AC-1.2 a source is known for 30 days", async () => {
    await passwordAccepted({ userId: USER, address: EMAIL }, IP);
    jest.setSystemTime(NOW.getTime() + 30 * DAY - 1);
    await reachTotal();
    expect(await allowPasswordAttempt(signin(), IP)).toBe(true);
    jest.setSystemTime(NOW.getTime() + 30 * DAY);
    expect(await allowPasswordAttempt(signin(), IP)).toBe(false);
  });
});

describe("stored values", () => {
  it("AC-1.4 hold no address, account id or IP", async () => {
    await attempts(1);
    await attempts(1, profile);
    await attempts(1, signin(), null);
    await passwordAccepted({ userId: USER, address: EMAIL }, IP);
    expect(stored().length).toBeGreaterThan(3);
    for (const doc of stored()) {
      expect(doc._id).toMatch(/^pw:[a-z:]+[0-9a-f:]+$/);
      expect(doc.key).toBe(doc._id);
      expect(doc.expiresAt).toBeInstanceOf(Date);
    }
    const text = JSON.stringify(stored());
    for (const value of [EMAIL, USER, IP]) expect(text).not.toContain(value);
  });
});

describe("passwordAccepted", () => {
  it("AC-1.7 clears both source counters and records the source", async () => {
    await attempts(10);
    await attempts(10, profile);
    await passwordAccepted({ userId: USER, address: EMAIL }, IP);
    expect(stored().filter((d) => d.key.includes(":source:"))).toEqual([]);
    expect(row(knownKey)).toMatchObject({ key: knownKey, expiresAt: new Date(NOW.getTime() + 30 * DAY) });
    expect(row(totalKey)).toMatchObject({ count: 10 });
    expect(await allowPasswordAttempt(signin(), IP)).toBe(true);
    expect(await allowPasswordAttempt(profile, IP)).toBe(true);
  });

  it("AC-1.7 renews the record on each success", async () => {
    await passwordAccepted({ userId: USER, address: EMAIL }, IP);
    jest.setSystemTime(NOW.getTime() + DAY);
    await passwordAccepted({ userId: USER, address: EMAIL }, IP);
    expect(stored()).toHaveLength(1);
    expect(row(knownKey)).toMatchObject({ expiresAt: new Date(NOW.getTime() + 31 * DAY) });
  });

  it("AC-1.7 records no source without an IP, and clears the counter", async () => {
    await attempts(10, signin(), null);
    await passwordAccepted({ userId: USER, address: EMAIL }, null);
    expect(stored().map((d) => d.key)).toEqual([totalKey]);
  });

  it("AC-1.9 ignores a store failure and logs it without personal data", async () => {
    mockConnect.mockRejectedValue(new Error(`down ${EMAIL}`));
    await expect(passwordAccepted({ userId: USER, address: EMAIL }, IP)).resolves.toBeUndefined();
    expect(mockWarn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockWarn.mock.calls)).not.toContain(EMAIL);
  });
});

it("AC-1.8 counts Profile checks per account, separately from sign-in", async () => {
  expect(await attempts(11, profile)).toEqual([...Array(10).fill(true), false]);
  expect(await allowPasswordAttempt(signin(), IP)).toBe(true);
  expect(await allowPasswordAttempt({ ...profile, userId: "b".repeat(24) }, IP)).toBe(true);
});

describe("when the store cannot be used", () => {
  it("AC-1.9 counts in process with the same limit, and logs no address or IP", async () => {
    mockConnect.mockRejectedValue(new Error(`down ${EMAIL} ${IP}`));
    expect(await attempts(11)).toEqual([...Array(10).fill(true), false]);
    expect(mockWarn).toHaveBeenCalled();
    const text = JSON.stringify(mockWarn.mock.calls);
    for (const value of [EMAIL, IP, addressKey(EMAIL)]) expect(text).not.toContain(value);
  });

  it("AC-1.9 applies the total limit in process, and still finds a known source", async () => {
    await passwordAccepted({ userId: USER, address: EMAIL }, IP);
    failWrites();
    await reachTotal();
    expect(await allowPasswordAttempt(signin(), "203.0.113.8")).toBe(false);
    expect(await allowPasswordAttempt(signin(), IP)).toBe(true);
  });

  it("AC-1.9 starts a new window in process after 15 minutes", async () => {
    failWrites();
    await attempts(11);
    jest.setSystemTime(NOW.getTime() + PASSWORD_LIMITS.windowMs);
    expect(await allowPasswordAttempt(signin(), IP)).toBe(true);
  });

  it("AC-1.9 clears the counter in process on success", async () => {
    failWrites();
    await attempts(10);
    await passwordAccepted({ userId: USER, address: EMAIL }, IP);
    expect(await allowPasswordAttempt(signin(), IP)).toBe(true);
  });

  it("AC-1.9 uses the shared count again once the store is back", async () => {
    await attempts(9);
    failWrites();
    await attempts(11);
    fake.state.failOn = null;
    expect(await attempts(2)).toEqual([true, false]);
  });

  it("AC-1.9 does not depend on the indexes", async () => {
    fake.state.failOn = (op) => op.method === "createIndex";
    expect(await attempts(11)).toEqual([...Array(10).fill(true), false]);
    expect(row(sourceKey)).toMatchObject({ count: 11 });
    expect(mockWarn).not.toHaveBeenCalled();
  });

  it("AC-1.9 keeps at most 5,000 counters in process and drops the oldest first", async () => {
    mockConnect.mockRejectedValue(new Error("down"));
    await attempts(11);
    // Each address uses two counters.
    for (let i = 0; i < 2498; i += 1) await allowPasswordAttempt(signin(`u${i}@example.com`), IP);
    expect(await allowPasswordAttempt(signin(), IP)).toBe(false);
    for (let i = 0; i < 2; i += 1) await allowPasswordAttempt(signin(`v${i}@example.com`), IP);
    expect(await allowPasswordAttempt(signin(), IP)).toBe(true);
  });
});
