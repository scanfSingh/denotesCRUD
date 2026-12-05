import { diffIstDays } from "./istDay";

/** Users whose last answer is older than this many IST days are no longer emailed. */
export const MAX_LAPSED_DAYS = 14;
/** At most this many reminders in the trailing window. */
export const MAX_REMINDERS_PER_WINDOW = 3;
export const REMINDER_WINDOW_DAYS = 7;

export interface ReminderCandidate {
  emailVerified: unknown;
  /** Absent means opted in. */
  dailyPracticeReminders?: boolean | null;
  /** Streak doc lastDay; absent for never-practised users. */
  lastDay?: string | null;
  completedToday: boolean;
  /** Reminders already sent in the trailing REMINDER_WINDOW_DAYS days. */
  recentReminderCount: number;
}

export function isReminderEligible(c: ReminderCandidate, today: string): boolean {
  if (c.emailVerified !== true) return false;
  if (c.dailyPracticeReminders === false) return false;
  if (c.completedToday) return false;
  if (!c.lastDay) return false;
  const age = diffIstDays(c.lastDay, today);
  if (age < 1 || age > MAX_LAPSED_DAYS) return false;
  if (c.recentReminderCount >= MAX_REMINDERS_PER_WINDOW) return false;
  return true;
}

export const DEFAULT_REMINDER_CAP = 200;
export const MAX_REMINDER_CAP = 1000;

export function getReminderCap(raw: string | undefined = process.env.DAILY_PRACTICE_REMINDER_CAP): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(n)) return DEFAULT_REMINDER_CAP;
  return Math.min(MAX_REMINDER_CAP, Math.max(1, n));
}
