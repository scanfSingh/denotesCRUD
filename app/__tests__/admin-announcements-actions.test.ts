/** @jest-environment node */
const isAdmin = jest.fn();
jest.mock("@/app/actions", () => ({
  isCurrentUserAdmin: () => isAdmin(),
  getCurrentUserId: jest.fn().mockResolvedValue("a".repeat(24)),
}));
jest.mock("@/lib/logger", () => ({ logger: { info: jest.fn(), warn: jest.fn() }, logError: jest.fn() }));
let configured = true;
jest.mock("@/lib/email", () => ({ isEmailConfigured: () => configured, sendAnnouncementEmail: jest.fn() }));
jest.mock("@/lib/announcements/store", () => ({
  countRecipients: jest.fn(),
  countUsers: jest.fn(),
  createDraft: jest.fn(),
  getAnnouncement: jest.fn(),
  listAdminRows: jest.fn(),
  publishById: jest.fn(),
  unpublishById: jest.fn(),
}));
import * as storeMod from "@/lib/announcements/store";
const store = storeMod as jest.Mocked<typeof storeMod>;
const run = jest.fn().mockResolvedValue({ ok: true, considered: 0, sent: 0, failed: 0 });
jest.mock("@/lib/announcements/send", () => ({
  canSendAnnouncementEmails: () => configured,
  runAnnouncementEmails: (...a: unknown[]) => run(...a),
}));

import {
  getAnnouncementsAdminData,
  publishAnnouncement,
  saveAnnouncement,
  sendAnnouncementEmailsNow,
  unpublishAnnouncement,
} from "../admin-announcements-actions";

const input = { title: "T", summary: "S", label: "new", email: true };
const ID = "e".repeat(24);

beforeEach(() => {
  jest.clearAllMocks();
  isAdmin.mockResolvedValue(true);
  configured = true;
  store.countRecipients.mockResolvedValue(4);
  store.countUsers.mockResolvedValue(10);
  store.createDraft.mockResolvedValue("d".repeat(24));
  store.listAdminRows.mockResolvedValue([]);
  store.publishById.mockResolvedValue(true);
  store.unpublishById.mockResolvedValue(true);
});

describe("admin gate", () => {
  it("every action refuses non-admins with no database or send activity", async () => {
    isAdmin.mockResolvedValue(false);
    expect((await getAnnouncementsAdminData()).success).toBe(false);
    expect((await saveAnnouncement(input, "publish")).success).toBe(false);
    expect((await publishAnnouncement(ID, true)).success).toBe(false);
    expect((await unpublishAnnouncement(ID)).success).toBe(false);
    expect((await sendAnnouncementEmailsNow(ID)).ok).toBe(false);
    for (const fn of Object.values(storeMod).filter((v) => typeof v === "function")) expect(fn).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});

describe("saveAnnouncement", () => {
  it("returns field errors and writes nothing for invalid input", async () => {
    const r = await saveAnnouncement({ ...input, title: "" }, "draft");
    expect(r.success).toBe(false);
    expect(r.fieldErrors?.title).toBeTruthy();
    expect(store.createDraft).not.toHaveBeenCalled();
  });

  it("draft is created but not published", async () => {
    const r = await saveAnnouncement(input, "draft");
    expect(r).toEqual({ success: true, id: "d".repeat(24) });
    expect(store.publishById).not.toHaveBeenCalled();
  });

  it("publish queues the email with the recipient count", async () => {
    await saveAnnouncement(input, "publish");
    expect(store.publishById).toHaveBeenCalledWith("d".repeat(24), { status: "queued", targetCount: 4 });
  });

  it("publish with the box unticked is in-app only", async () => {
    await saveAnnouncement({ ...input, email: false }, "publish");
    expect(store.publishById).toHaveBeenCalledWith(expect.any(String), { status: "none" });
  });

  it("publish succeeds when email is not configured and records the skip", async () => {
    configured = false;
    const r = await saveAnnouncement(input, "publish");
    expect(r.success).toBe(true);
    expect(store.publishById).toHaveBeenCalledWith(expect.any(String), { status: "skipped_not_configured" });
  });
});

describe("publish / unpublish", () => {
  it("a double click is a no-op that still reports success", async () => {
    store.publishById.mockResolvedValueOnce(false);
    store.getAnnouncement.mockResolvedValueOnce({ status: "published" } as never);
    expect(await publishAnnouncement(ID, false)).toEqual({ success: true });
  });

  it("reports not found for a missing id", async () => {
    store.publishById.mockResolvedValueOnce(false);
    store.getAnnouncement.mockResolvedValueOnce(null);
    expect((await publishAnnouncement(ID, false)).success).toBe(false);
  });

  it("unpublish delegates to the store", async () => {
    expect(await unpublishAnnouncement(ID)).toEqual({ success: true });
    expect(store.unpublishById).toHaveBeenCalledWith(ID);
  });

  it("send now runs a bounded batch", async () => {
    await sendAnnouncementEmailsNow(ID);
    expect(run).toHaveBeenCalledWith({ cap: 40, budgetMs: 8000, announcementId: ID });
  });
});

describe("admin data", () => {
  it("returns rows, recipient count and email availability", async () => {
    const r = await getAnnouncementsAdminData();
    expect(r).toMatchObject({ success: true, recipientCount: 4, totalUsers: 10, emailAvailable: true });
  });
});
