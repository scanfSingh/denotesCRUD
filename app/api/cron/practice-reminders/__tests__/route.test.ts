/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a), logger: { info: jest.fn(), warn: jest.fn() } }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { dailyPractice: { enabled: true, reminders: true } } }));
let configured = true;
jest.mock("@/lib/email", () => ({ isEmailConfigured: () => configured }));
const mockRun = jest.fn();
jest.mock("@/lib/dailyPractice/reminders", () => ({ runPracticeReminders: (...a: unknown[]) => mockRun(...a) }));

const mockPending = jest.fn();
jest.mock("@/lib/account/deletion", () => ({ runPendingDeletions: (...a: unknown[]) => mockPending(...a) }));

import { GET } from "../route";
import { featureFlags } from "@/lib/featureFlags";

const mockFlags = featureFlags as unknown as { dailyPractice: { enabled: boolean; reminders: boolean } };

const SECRET = "cron-secret-value-123";
const req = (auth?: string) =>
  new Request("http://localhost/api/cron/practice-reminders", { headers: auth ? { authorization: auth } : {} });
const saved = process.env.CRON_SECRET;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.CRON_SECRET = SECRET;
  mockFlags.dailyPractice.enabled = true;
  mockFlags.dailyPractice.reminders = true;
  configured = true;
  mockRun.mockResolvedValue({ ok: true, considered: 3, sent: 2, failed: 1 });
});
afterAll(() => {
  if (saved === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = saved;
});

describe("GET /api/cron/practice-reminders", () => {
  it("401 for missing, wrong, or unset secret and never runs", async () => {
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req("Bearer nope"))).status).toBe(401);
    expect((await GET(req(SECRET))).status).toBe(401);
    delete process.env.CRON_SECRET;
    expect((await GET(req("Bearer "))).status).toBe(401);
    expect((await GET(req("Bearer undefined"))).status).toBe(401);
    expect(mockRun).not.toHaveBeenCalled();
    expect(mockPending).not.toHaveBeenCalled();
  });
  it("finishes account deletions first, also with the reminders and email off, and the reply does not change", async () => {
    mockPending.mockImplementationOnce(async () => { expect(mockRun).not.toHaveBeenCalled(); });
    expect(await (await GET(req(`Bearer ${SECRET}`))).json()).toEqual({ ok: true, considered: 3, sent: 2, failed: 1 });
    mockFlags.dailyPractice.enabled = false;
    expect(await (await GET(req(`Bearer ${SECRET}`))).json()).toEqual({ ok: true, considered: 0, sent: 0, failed: 0, skipped: "flag-off" });
    mockFlags.dailyPractice.enabled = true;
    configured = false;
    await GET(req(`Bearer ${SECRET}`));
    expect(mockPending).toHaveBeenCalledTimes(3);
  });
  it("reports flag-off with a valid secret", async () => {
    mockFlags.dailyPractice.reminders = false;
    const res = await GET(req(`Bearer ${SECRET}`));
    expect(await res.json()).toMatchObject({ ok: true, skipped: "flag-off", sent: 0 });
    expect(mockRun).not.toHaveBeenCalled();
  });
  it("reports email-not-configured", async () => {
    configured = false;
    const res = await GET(req(`Bearer ${SECRET}`));
    expect(await res.json()).toMatchObject({ skipped: "email-not-configured", sent: 0 });
    expect(mockRun).not.toHaveBeenCalled();
  });
  it("runs and returns counts only", async () => {
    const res = await GET(req(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    const text = JSON.stringify(await res.json());
    expect(JSON.parse(text)).toEqual({ ok: true, considered: 3, sent: 2, failed: 1 });
    expect(text).not.toContain(SECRET);
    expect(text).not.toMatch(/@/);
  });
  it("returns 500 with counts only when the run throws", async () => {
    mockRun.mockRejectedValueOnce(new Error("db down user@example.com"));
    const res = await GET(req(`Bearer ${SECRET}`));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("db down");
  });
});
