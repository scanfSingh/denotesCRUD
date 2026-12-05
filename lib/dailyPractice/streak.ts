import { addIstDays } from "./istDay";

export interface StreakState {
  current: number;
  best: number;
  lastDay: string;
}

/** Streak after a completed answer on `day`. Same-day repeats leave it unchanged. */
export function nextStreak(prev: StreakState | null | undefined, day: string): StreakState {
  if (!prev) return { current: 1, best: 1, lastDay: day };
  if (prev.lastDay === day) return { ...prev };
  const current = prev.lastDay === addIstDays(day, -1) ? prev.current + 1 : 1;
  return { current, best: Math.max(prev.best, current), lastDay: day };
}

/** Streak to show on `today`: current drops to 0 once the last answer is older than yesterday. */
export function displayStreak(
  prev: StreakState | null | undefined,
  today: string
): { current: number; best: number } {
  if (!prev) return { current: 0, best: 0 };
  const alive = prev.lastDay === today || prev.lastDay === addIstDays(today, -1);
  return { current: alive ? prev.current : 0, best: prev.best };
}
