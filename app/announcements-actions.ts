"use server";

import { getCurrentUserId } from "./actions";
import { logError } from "@/lib/logger";
import { featureFlags } from "@/lib/featureFlags";
import { countUnread, getUserReadState, listPublished, markRead, setFeatureEmailPref } from "@/lib/announcements/store";
import type { WhatsNewData } from "@/types/announcements";

const EMPTY: WhatsNewData = { items: [], unreadCount: 0, featureEmails: true };

export async function getWhatsNew(): Promise<WhatsNewData> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.announcements.enabled) return EMPTY;
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return EMPTY;
    const { lastReadAt, featureEmails } = await getUserReadState(userId);
    const [items, unreadCount] = await Promise.all([listPublished(lastReadAt), countUnread(lastReadAt)]);
    return { items, unreadCount, featureEmails };
  } catch (error) {
    logError("action/getWhatsNew", error, { userId: logUserId });
    return EMPTY;
  }
}

export async function markAnnouncementsRead(): Promise<{ success: boolean; unreadCount: number }> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.announcements.enabled) return { success: false, unreadCount: 0 };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, unreadCount: 0 };
    await markRead(userId);
    return { success: true, unreadCount: 0 };
  } catch (error) {
    logError("action/markAnnouncementsRead", error, { userId: logUserId });
    return { success: false, unreadCount: 0 };
  }
}

export async function setFeatureEmailsPreference(enabled: boolean): Promise<{ success: boolean; error?: string }> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.announcements.enabled) return { success: false, error: "Announcements are turned off." };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Please sign in." };
    const ok = await setFeatureEmailPref(userId, enabled === true);
    return ok ? { success: true } : { success: false, error: "Could not save your preference." };
  } catch (error) {
    logError("action/setFeatureEmailsPreference", error, { userId: logUserId });
    return { success: false, error: "Could not save your preference." };
  }
}
