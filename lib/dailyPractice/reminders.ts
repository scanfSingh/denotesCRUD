import { logger, logError } from "@/lib/logger";
import { isEmailConfigured, sendPracticeReminderEmail } from "@/lib/email";
import type { PracticeReminderRunResult } from "@/types/dailyPractice";
import { getReminderCap, isReminderEligible } from "./eligibility";
import { istDayKey } from "./istDay";
import { claimReminder, listReminderCandidates, releaseReminder } from "./store";
import { signUnsubscribeToken } from "./unsubscribeToken";

const BATCH_SIZE = 10;
const PAGE_SIZE = 100;

/**
 * Selects eligible users, claims the per-user per-day row before sending (so a second run cannot double send),
 * sends in batches and stops at the cap. Logs and returns counts only; never addresses or tokens.
 */
export async function runPracticeReminders(now: Date = new Date()): Promise<PracticeReminderRunResult> {
  const result: PracticeReminderRunResult = { ok: true, considered: 0, sent: 0, failed: 0 };
  if (!isEmailConfigured()) return { ...result, skipped: "email-not-configured" };
  if (!signUnsubscribeToken("0".repeat(24))) return { ...result, ok: false, skipped: "secret-not-configured" };

  const today = istDayKey(now);
  const cap = getReminderCap();
  let skip = 0;

  while (result.sent + result.failed < cap) {
    const { rows, exhausted } = await listReminderCandidates(today, skip, PAGE_SIZE);
    skip += PAGE_SIZE;
    const eligible = rows.filter((r) => isReminderEligible(r, today));
    result.considered += rows.length;

    for (let i = 0; i < eligible.length && result.sent + result.failed < cap; i += BATCH_SIZE) {
      const room = cap - result.sent - result.failed;
      const batch = eligible.slice(i, i + Math.min(BATCH_SIZE, room));
      const outcomes = await Promise.all(
        batch.map(async (row): Promise<"sent" | "failed" | "skipped"> => {
          try {
            if (!(await claimReminder(row.userId, today))) return "skipped";
            const token = signUnsubscribeToken(row.userId);
            let ok = false;
            if (token) {
              try {
                ok = await sendPracticeReminderEmail(row.email, token);
              } catch (error) {
                logError("lib/dailyPractice/reminders", error, { operation: "send", userId: row.userId });
              }
            }
            if (!ok) {
              await releaseReminder(row.userId, today);
              return "failed";
            }
            return "sent";
          } catch (error) {
            logError("lib/dailyPractice/reminders", error, { operation: "claim", userId: row.userId });
            return "failed";
          }
        })
      );
      for (const o of outcomes) {
        if (o === "sent") result.sent++;
        else if (o === "failed") result.failed++;
      }
    }
    if (exhausted) break;
  }

  logger.info("lib/dailyPractice/reminders", "Practice reminders run finished", {
    operation: "run",
    considered: result.considered,
    sent: result.sent,
    failed: result.failed,
  });
  return result;
}
