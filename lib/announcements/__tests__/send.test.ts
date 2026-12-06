/** @jest-environment node */
import { ObjectId } from "mongodb";

const sendEmail = jest.fn();
let configured = true;
jest.mock("@/lib/email", () => ({
  isEmailConfigured: () => configured,
  sendAnnouncementEmail: (...a: unknown[]) => sendEmail(...a),
}));
jest.mock("@/lib/logger", () => ({ logger: { info: jest.fn(), warn: jest.fn() }, logError: jest.fn() }));

// In-memory send log + users standing in for Mongo.
let users: { userId: string; email: string; name?: string }[] = [];
let log: Map<string, "claimed" | "sent">;
let drainable: any[] = [];
const setEmailStatus = jest.fn();
jest.mock("../store", () => ({
  listDrainable: async () => drainable,
  listRecipientPage: async (after: string | null, size: number) => {
    const rows = users.filter((u) => !after || u.userId > after).slice(0, size);
    return { rows, exhausted: rows.length < size };
  },
  listLoggedUserIds: async (_id: ObjectId, ids: string[]) => new Set(ids.filter((i) => log.has(i))),
  claimSend: async (_id: ObjectId, uid: string) => {
    if (log.has(uid)) return false;
    log.set(uid, "claimed");
    return true;
  },
  markSent: async (_id: ObjectId, uid: string) => void log.set(uid, "sent"),
  releaseSend: async (_id: ObjectId, uid: string) => void log.delete(uid),
  countSent: async () => Array.from(log.values()).filter((v) => v === "sent").length,
  setEmailStatus: (...a: unknown[]) => setEmailStatus(...a),
}));

import { runAnnouncementEmails } from "../send";

const makeUsers = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ userId: String(i).padStart(24, "0"), email: `u${i}@x.test`, name: `User ${i}` }));
const ann = () => ({ _id: new ObjectId(), title: "T", summary: "S", label: "new", email: { status: "queued" } });

beforeEach(() => {
  process.env.AUTH_SECRET = "s".repeat(40);
  configured = true;
  users = makeUsers(12);
  log = new Map();
  drainable = [ann()];
  sendEmail.mockReset().mockResolvedValue(true);
  setEmailStatus.mockReset();
});

describe("runAnnouncementEmails", () => {
  it("sends each user once and marks the announcement sent; a second run sends nothing", async () => {
    const first = await runAnnouncementEmails({ cap: 100 });
    expect(first).toMatchObject({ ok: true, sent: 12, failed: 0 });
    expect(setEmailStatus).toHaveBeenLastCalledWith(expect.anything(), "sent", { sentCount: 12 });
    sendEmail.mockClear();
    const second = await runAnnouncementEmails({ cap: 100 });
    expect(second.sent).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("respects the cap and reports partial", async () => {
    const r = await runAnnouncementEmails({ cap: 5 });
    expect(r.sent).toBe(5);
    expect(sendEmail).toHaveBeenCalledTimes(5);
    expect(setEmailStatus).toHaveBeenLastCalledWith(expect.anything(), "partial", { sentCount: 5 });
  });

  it("never runs more than 10 sends at once", async () => {
    let active = 0;
    let peak = 0;
    sendEmail.mockImplementation(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 2));
      active--;
      return true;
    });
    await runAnnouncementEmails({ cap: 100 });
    expect(peak).toBeLessThanOrEqual(10);
  });

  it("skips users another run already claimed", async () => {
    log.set(users[0].userId, "claimed");
    const r = await runAnnouncementEmails({ cap: 100 });
    expect(r.sent).toBe(11);
  });

  it("releases the claim on a failed send so a later run retries", async () => {
    users = makeUsers(1);
    sendEmail.mockResolvedValueOnce(false);
    const r1 = await runAnnouncementEmails({ cap: 10 });
    expect(r1).toMatchObject({ sent: 0, failed: 1 });
    expect(log.size).toBe(0);
    expect(setEmailStatus).toHaveBeenLastCalledWith(expect.anything(), "partial", { sentCount: 0 });
    const r2 = await runAnnouncementEmails({ cap: 10 });
    expect(r2.sent).toBe(1);
  });

  it("a throwing provider yields a failed count, not an exception", async () => {
    sendEmail.mockRejectedValue(new Error("down"));
    const r = await runAnnouncementEmails({ cap: 3 });
    expect(r).toMatchObject({ ok: true, sent: 0, failed: 3 });
  });

  it("concurrent runs send each user at most once", async () => {
    const [a, b] = await Promise.all([runAnnouncementEmails({ cap: 100 }), runAnnouncementEmails({ cap: 100 })]);
    expect(a.sent + b.sent).toBe(12);
    expect(sendEmail).toHaveBeenCalledTimes(12);
  });

  it("when email is not configured nothing is attempted and the status is recorded", async () => {
    configured = false;
    const r = await runAnnouncementEmails();
    expect(r.skipped).toBe("email-not-configured");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(setEmailStatus).toHaveBeenCalledWith(expect.anything(), "skipped_not_configured");
  });

  it("stops starting batches once the time budget is spent", async () => {
    users = makeUsers(30);
    sendEmail.mockImplementation(() => new Promise((r) => setTimeout(() => r(true), 20)));
    const r = await runAnnouncementEmails({ cap: 100, budgetMs: 1 });
    expect(r.sent).toBeLessThan(30);
    expect(r.sent).toBeLessThanOrEqual(10);
  });
});
