export type DailyPracticeStatus = "assigned" | "completed";

export interface StreakView {
  current: number;
  best: number;
}

export interface DailyPracticeView extends StreakView {
  /** IST day key, YYYY-MM-DD. */
  day: string;
  question: string;
  topic: string;
  status: DailyPracticeStatus;
  score?: number;
  feedback?: string;
}

export type SubmitDailyPracticeResult =
  | { success: true; view: DailyPracticeView }
  | { success: false; error: string; code?: string };

export interface PracticeReminderRunResult {
  ok: boolean;
  skipped?: "flag-off" | "email-not-configured" | "secret-not-configured";
  considered: number;
  sent: number;
  failed: number;
}
