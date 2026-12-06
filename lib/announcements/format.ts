import type { AnnouncementEmailStatus, AnnouncementLabel } from "@/types/announcements";

export const LABEL_TEXT: Record<AnnouncementLabel, string> = {
  new: "New",
  improved: "Improved",
  fix: "Fix",
};

/** Unread badge text: hidden (empty) at 0, "9+" above 9. */
export function formatBadge(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  return n > 9 ? "9+" : String(n);
}

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDay(d: Date): number {
  return Math.floor(d.getTime() / DAY_MS);
}

/** "Today", "Yesterday", "N days ago" within 7 days, else "6 Dec" (en-GB, UTC). */
export function formatShortDate(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diff = utcDay(now) - utcDay(d);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return `${diff} days ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function emailStatusLabel(status: AnnouncementEmailStatus, sentCount: number, targetCount: number): string {
  switch (status) {
    case "sent":
      return `Sent ${sentCount}`;
    case "queued":
      return "Queued";
    case "partial":
      return `Partial ${sentCount} of ${targetCount}`;
    case "skipped_not_configured":
      return "Email skipped: not configured";
    case "cancelled":
      return "Email cancelled";
    case "skipped_flag_off":
    case "none":
    default:
      return "In-app only";
  }
}

/** Whole-number percentage of users who have read the announcement; 0 when there are no users. */
export function readPercent(readCount: number, totalUsers: number): number {
  if (!totalUsers || totalUsers <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((readCount / totalUsers) * 100)));
}
