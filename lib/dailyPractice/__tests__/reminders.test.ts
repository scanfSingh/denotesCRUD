/** @jest-environment node */
const mockInfo = jest.fn();
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logger: { info: (...a: unknown[]) => mockInfo(...a), warn: jest.fn(), error: jest.fn() },
  logError: (...a: unknown[]) => mockLogError(...a),
}));
const mockSend = jest.fn();
let emailConfigured = true;
jest.mock("@/lib/email", () => ({
  isEmailConfigured: () => emailConfigured,
  sendPracticeReminderEmail: (...a: unknown[]) => mockSend(...a),
}));
const mockList = jest.fn();
const mockClaim = jest.fn();
const mockRelease = jest.fn();
jest.mock("../store", () => ({
  listReminderCandidates: (...a: unknown[]) => mockList(...a),
  claimReminder: (...a: unknown[]) => mockClaim(...a),
  releaseReminder: (...a: unknown[]) => mockRelease(...a),
}));

import { runPracticeReminders } from "../reminders";

const NOW = new Date("2026-12-20T13:30:00Z");

function row(i: number, over: Record<string, unknown> = {}) {
  return {
    userId: i.toString(16).padStart(24, "0"),
    email: `user${i}@example.com`,
    emailVerified: true,
    lastDay: "2026-12-19",
    completedToday: false,
    recentReminderCount: 0,
    ...over,
  };
}

const saved = { cap: process.env.DAILY_PRACTICE_REMINDER_CAP, s: process.env.AUTH_SECRET };
beforeEach(() => {
  jest.clearAllMocks();
  emailConfigured = true;
  process.env.AUTH_SECRET = "z".repeat(40);
  delete process.env.DAILY_PRACTICE_REMINDER_CAP;
  mockClaim.mockResolvedValue(true);
  mockSend.mockResolvedValue(true);
});
afterAll(() => {
  if (saved.cap === undefined) delete process.env.DAILY_PRACTICE_REMINDER_CAP;
  else process.env.DAILY_PRACTICE_REMINDER_CAP = saved.cap;
  if (saved.s === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = saved.s;
});

describe("runPracticeReminders", () => {
  it("sends to eligible users only", async () => {
    mockList.mockResolvedValueOnce({
      rows: [row(1), row(2, { emailVerified: false }), row(3, { dailyPracticeReminders: false })],
      exhausted: true,
    });
    const r = await runPracticeReminders(NOW);
    expect(r).toMatchObject({ ok: true, sent: 1, failed: 0, considered: 3 });
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toBe("user1@example.com");
  });

  it("skips a user whose claim already exists (second run same day sends once)", async () => {
    mockList.mockResolvedValue({ rows: [row(1)], exhausted: true });
    mockClaim.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const a = await runPracticeReminders(NOW);
    const b = await runPracticeReminders(NOW);
    expect(a.sent).toBe(1);
    expect(b.sent).toBe(0);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it("claims before sending and releases the claim on send failure", async () => {
    mockList.mockResolvedValueOnce({ rows: [row(1)], exhausted: true });
    mockSend.mockResolvedValueOnce(false);
    const r = await runPracticeReminders(NOW);
    expect(r).toMatchObject({ sent: 0, failed: 1 });
    expect(mockRelease).toHaveBeenCalledWith(row(1).userId, "2026-12-20");
    expect(mockClaim.mock.invocationCallOrder[0]).toBeLessThan(mockSend.mock.invocationCallOrder[0]);
  });

  it("releases the claim when the send throws", async () => {
    mockList.mockResolvedValueOnce({ rows: [row(1)], exhausted: true });
    mockSend.mockRejectedValueOnce(new Error("boom"));
    const r = await runPracticeReminders(NOW);
    expect(r.failed).toBe(1);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("stops at the cap and sends in batches", async () => {
    process.env.DAILY_PRACTICE_REMINDER_CAP = "15";
    const rows = Array.from({ length: 40 }, (_, i) => row(i + 1));
    mockList.mockResolvedValueOnce({ rows, exhausted: true });
    let inFlight = 0;
    let maxInFlight = 0;
    mockSend.mockImplementation(async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 1));
      inFlight--;
      return true;
    });
    const r = await runPracticeReminders(NOW);
    expect(r.sent).toBe(15);
    expect(maxInFlight).toBeLessThanOrEqual(10);
  });

  it("no-ops without email configured or secret", async () => {
    emailConfigured = false;
    expect((await runPracticeReminders(NOW)).skipped).toBe("email-not-configured");
    emailConfigured = true;
    delete process.env.AUTH_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    expect((await runPracticeReminders(NOW)).skipped).toBe("secret-not-configured");
    expect(mockList).not.toHaveBeenCalled();
  });

  it("logs no addresses or tokens", async () => {
    mockList.mockResolvedValueOnce({ rows: [row(1), row(2)], exhausted: true });
    mockSend.mockRejectedValueOnce(new Error("x"));
    await runPracticeReminders(NOW);
    const logged = JSON.stringify([mockInfo.mock.calls, mockLogError.mock.calls.map((c) => c.slice(0, 1).concat(c.slice(2)))]);
    expect(logged).not.toMatch(/@/);
    expect(logged).not.toContain("practice/unsubscribe");
  });
});
