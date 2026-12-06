/** @jest-environment node */
const getCurrentUserId = jest.fn();
jest.mock("@/app/actions", () => ({ getCurrentUserId: () => getCurrentUserId() }));
jest.mock("@/lib/logger", () => ({ logger: { info: jest.fn(), warn: jest.fn() }, logError: jest.fn() }));
jest.mock("@/lib/announcements/store", () => ({
  countUnread: jest.fn(),
  getUserReadState: jest.fn(),
  listPublished: jest.fn(),
  markRead: jest.fn(),
  setFeatureEmailPref: jest.fn(),
}));
import * as storeMod from "@/lib/announcements/store";
const store = storeMod as jest.Mocked<typeof storeMod>;

import { getWhatsNew, markAnnouncementsRead, setFeatureEmailsPreference } from "../announcements-actions";

beforeEach(() => {
  jest.clearAllMocks();
  getCurrentUserId.mockResolvedValue("a".repeat(24));
  store.countUnread.mockResolvedValue(2);
  store.getUserReadState.mockResolvedValue({ lastReadAt: new Date(0), featureEmails: false });
  store.listPublished.mockResolvedValue([{ id: "1" }] as never);
  store.markRead.mockResolvedValue(undefined);
  store.setFeatureEmailPref.mockResolvedValue(true);
});

describe("announcements user actions", () => {
  it("returns empty data and touches nothing when signed out", async () => {
    getCurrentUserId.mockResolvedValue(null);
    expect(await getWhatsNew()).toEqual({ items: [], unreadCount: 0, featureEmails: true });
    expect((await markAnnouncementsRead()).success).toBe(false);
    expect((await setFeatureEmailsPreference(false)).success).toBe(false);
    expect(store.markRead).not.toHaveBeenCalled();
    expect(store.setFeatureEmailPref).not.toHaveBeenCalled();
  });

  it("getWhatsNew returns items, count and the stored preference", async () => {
    expect(await getWhatsNew()).toEqual({ items: [{ id: "1" }], unreadCount: 2, featureEmails: false });
  });

  it("markAnnouncementsRead and the preference are scoped to the session user", async () => {
    expect(await markAnnouncementsRead()).toEqual({ success: true, unreadCount: 0 });
    expect(store.markRead).toHaveBeenCalledWith("a".repeat(24));
    expect(await setFeatureEmailsPreference(false)).toEqual({ success: true });
    expect(store.setFeatureEmailPref).toHaveBeenCalledWith("a".repeat(24), false);
  });

  it("returns a failure object instead of throwing", async () => {
    store.setFeatureEmailPref.mockRejectedValueOnce(new Error("db"));
    expect((await setFeatureEmailsPreference(true)).success).toBe(false);
  });
});
