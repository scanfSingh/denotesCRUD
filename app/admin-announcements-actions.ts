"use server";

import { isCurrentUserAdmin, getCurrentUserId } from "./actions";
import { logError } from "@/lib/logger";
import { isEmailConfigured } from "@/lib/email";
import { featureFlags } from "@/lib/featureFlags";
import { validateAnnouncementInput } from "@/lib/announcements/validate";
import {
  countRecipients,
  countUsers,
  createDraft,
  getAnnouncement,
  listAdminRows,
  publishById,
  unpublishById,
  type PublishEmailPlan,
} from "@/lib/announcements/store";
import { canSendAnnouncementEmails, runAnnouncementEmails } from "@/lib/announcements/send";
import type {
  AdminAnnouncementRow,
  AnnouncementFieldErrors,
  AnnouncementInput,
  SendRunResult,
} from "@/types/announcements";

const NOT_ADMIN = "Admin access required.";
const SEND_NOW_CAP = 40;
const SEND_NOW_BUDGET_MS = 8000;

function emailAvailable(): boolean {
  return featureFlags.announcements.email && isEmailConfigured();
}

async function planEmail(requested: boolean): Promise<PublishEmailPlan> {
  if (!requested) return { status: "none" };
  if (!featureFlags.announcements.email) return { status: "skipped_flag_off" };
  if (!canSendAnnouncementEmails()) return { status: "skipped_not_configured" };
  return { status: "queued", targetCount: await countRecipients() };
}

export async function getAnnouncementsAdminData(): Promise<
  | { success: true; rows: AdminAnnouncementRow[]; recipientCount: number; totalUsers: number; emailAvailable: boolean }
  | { success: false; error: string }
> {
  try {
    if (!(await isCurrentUserAdmin())) return { success: false, error: NOT_ADMIN };
    if (!featureFlags.announcements.enabled) return { success: false, error: "Announcements are turned off." };
    const [rows, recipientCount, totalUsers] = await Promise.all([listAdminRows(), countRecipients(), countUsers()]);
    return { success: true, rows, recipientCount, totalUsers, emailAvailable: emailAvailable() };
  } catch (error) {
    logError("action/getAnnouncementsAdminData", error);
    return { success: false, error: "Could not load announcements." };
  }
}

export async function saveAnnouncement(
  input: AnnouncementInput,
  mode: "draft" | "publish"
): Promise<{ success: boolean; id?: string; error?: string; fieldErrors?: AnnouncementFieldErrors }> {
  try {
    if (!(await isCurrentUserAdmin())) return { success: false, error: NOT_ADMIN };
    if (!featureFlags.announcements.enabled) return { success: false, error: "Announcements are turned off." };
    const userId = await getCurrentUserId();
    if (!userId) return { success: false, error: NOT_ADMIN };
    const parsed = validateAnnouncementInput(input);
    if (!parsed.ok) return { success: false, fieldErrors: parsed.fieldErrors };
    const wantsEmail = input?.email === true;
    const id = await createDraft(parsed.value, userId, wantsEmail);
    if (mode === "publish") {
      await publishById(id, await planEmail(wantsEmail));
    }
    return { success: true, id };
  } catch (error) {
    logError("action/saveAnnouncement", error);
    return { success: false, error: "Could not save the announcement." };
  }
}

export async function publishAnnouncement(id: string, email: boolean): Promise<{ success: boolean; error?: string }> {
  try {
    if (!(await isCurrentUserAdmin())) return { success: false, error: NOT_ADMIN };
    if (!featureFlags.announcements.enabled) return { success: false, error: "Announcements are turned off." };
    const won = await publishById(String(id), await planEmail(email === true));
    // A second click finds it already published: report success without changing anything.
    if (won) return { success: true };
    const existing = await getAnnouncement(String(id));
    return existing?.status === "published" ? { success: true } : { success: false, error: "Announcement not found." };
  } catch (error) {
    logError("action/publishAnnouncement", error);
    return { success: false, error: "Could not publish the announcement." };
  }
}

export async function unpublishAnnouncement(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (!(await isCurrentUserAdmin())) return { success: false, error: NOT_ADMIN };
    const ok = await unpublishById(String(id));
    return ok ? { success: true } : { success: false, error: "Announcement is not published." };
  } catch (error) {
    logError("action/unpublishAnnouncement", error);
    return { success: false, error: "Could not unpublish the announcement." };
  }
}

export async function sendAnnouncementEmailsNow(id: string): Promise<SendRunResult> {
  const empty: SendRunResult = { ok: false, considered: 0, sent: 0, failed: 0 };
  try {
    if (!(await isCurrentUserAdmin())) return { ...empty, skipped: "not-admin" };
    return await runAnnouncementEmails({
      cap: SEND_NOW_CAP,
      budgetMs: SEND_NOW_BUDGET_MS,
      announcementId: String(id),
    });
  } catch (error) {
    logError("action/sendAnnouncementEmailsNow", error);
    return empty;
  }
}
