import { logger, logError } from "@/lib/logger";
import { featureFlags } from "@/lib/featureFlags";
import { isEmailConfigured, sendAnnouncementEmail } from "@/lib/email";
import type { SendRunResult } from "@/types/announcements";
import { buildAnnouncementEmail } from "./email";
import {
  claimSend,
  countSent,
  listDrainable,
  listLoggedUserIds,
  listRecipientPage,
  markSent,
  releaseSend,
  setEmailStatus,
  type AnnouncementDoc,
} from "./store";
import { signAnnouncementUnsubscribeToken } from "./unsubscribeToken";

export const BATCH_SIZE = 10;
const PAGE_SIZE = 100;
export const DEFAULT_EMAIL_CAP = 200;
export const MAX_EMAIL_CAP = 1000;

export function getEmailCap(raw: string | undefined = process.env.ANNOUNCEMENT_EMAIL_CAP): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(n)) return DEFAULT_EMAIL_CAP;
  return Math.min(MAX_EMAIL_CAP, Math.max(1, n));
}

export interface RunOptions {
  cap?: number;
  /** Stop starting new batches once this many ms have elapsed. */
  budgetMs?: number;
  /** Restrict the run to one announcement. */
  announcementId?: string;
}

/** True when sending is possible at all: email provider and token secret are both configured. */
export function canSendAnnouncementEmails(): boolean {
  return isEmailConfigured() && !!signAnnouncementUnsubscribeToken("0".repeat(24));
}

/**
 * Drains queued/partial announcements. Each recipient is claimed in the send log before sending, so overlapping
 * runs, retries and double clicks never email anyone twice; a failed send releases the claim. Never throws.
 * Logs counts only, never addresses or tokens.
 */
export async function runAnnouncementEmails(options: RunOptions = {}): Promise<SendRunResult> {
  const result: SendRunResult = { ok: true, considered: 0, sent: 0, failed: 0 };
  try {
    const cap = options.cap ?? getEmailCap();
    const started = Date.now();
    const overBudget = () => options.budgetMs !== undefined && Date.now() - started >= options.budgetMs;

    if (!featureFlags.announcements.enabled) return { ...result, skipped: "flag-off" };
    const pending = await listDrainable(options.announcementId);
    if (!pending.length) return result;

    if (!featureFlags.announcements.email || !isEmailConfigured() || !signAnnouncementUnsubscribeToken("0".repeat(24))) {
      const status = featureFlags.announcements.email ? "skipped_not_configured" : "skipped_flag_off";
      for (const a of pending) await setEmailStatus(a._id, status);
      return { ...result, skipped: featureFlags.announcements.email ? "email-not-configured" : "flag-off" };
    }

    for (const announcement of pending) {
      if (result.sent + result.failed >= cap || overBudget()) break;
      await drainOne(announcement, cap, result, overBudget);
    }

    logger.info("lib/announcements/send", "Announcement emails run finished", {
      operation: "run",
      considered: result.considered,
      sent: result.sent,
      failed: result.failed,
    });
    return result;
  } catch (error) {
    logError("lib/announcements/send", error, { operation: "run" });
    return { ...result, ok: false };
  }
}

async function drainOne(
  announcement: AnnouncementDoc,
  cap: number,
  result: SendRunResult,
  overBudget: () => boolean
): Promise<void> {
  let afterId: string | null = null;
  let complete = false;
  let runFailed = 0;

  while (result.sent + result.failed < cap && !overBudget()) {
    const { rows, exhausted } = await listRecipientPage(afterId, PAGE_SIZE);
    if (rows.length) afterId = rows[rows.length - 1].userId;
    result.considered += rows.length;
    const logged = await listLoggedUserIds(announcement._id, rows.map((r) => r.userId));
    const todo = rows.filter((r) => !logged.has(r.userId));

    let stopped = false;
    for (let i = 0; i < todo.length; i += BATCH_SIZE) {
      const room = cap - result.sent - result.failed;
      if (room <= 0 || overBudget()) {
        stopped = true;
        break;
      }
      const batch = todo.slice(i, i + Math.min(BATCH_SIZE, room));
      const outcomes = await Promise.all(
        batch.map(async (row): Promise<"sent" | "failed" | "skipped"> => {
          try {
            if (!(await claimSend(announcement._id, row.userId))) return "skipped";
            let ok = false;
            try {
              const token = signAnnouncementUnsubscribeToken(row.userId);
              if (token) {
                const content = buildAnnouncementEmail({
                  title: announcement.title,
                  summary: announcement.summary,
                  label: announcement.label,
                  link: announcement.link,
                  linkText: announcement.linkText,
                  firstName: row.name?.split(/\s+/)[0],
                  unsubscribeToken: token,
                });
                ok = await sendAnnouncementEmail(row.email, content);
              }
            } catch (error) {
              logError("lib/announcements/send", error, { operation: "send", userId: row.userId });
            }
            if (!ok) {
              await releaseSend(announcement._id, row.userId);
              return "failed";
            }
            await markSent(announcement._id, row.userId);
            return "sent";
          } catch (error) {
            logError("lib/announcements/send", error, { operation: "claim", userId: row.userId });
            return "failed";
          }
        })
      );
      for (const o of outcomes) {
        if (o === "sent") result.sent++;
        else if (o === "failed") {
          result.failed++;
          runFailed++;
        }
      }
    }
    if (stopped) break;
    if (exhausted) {
      complete = true;
      break;
    }
  }

  const sentCount = await countSent(announcement._id);
  await setEmailStatus(announcement._id, complete && runFailed === 0 ? "sent" : "partial", { sentCount });
}
