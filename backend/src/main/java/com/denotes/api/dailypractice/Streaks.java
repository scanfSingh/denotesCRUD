package com.denotes.api.dailypractice;

/** Port of nextStreak in lib/dailyPractice/streak.ts. */
public final class Streaks {

    public record StreakState(int current, int best, String lastDay) {}

    private Streaks() {}

    /** Streak after a completed answer on {@code day}. Same-day repeats leave it unchanged. */
    public static StreakState next(StreakState prev, String day) {
        if (prev == null) return new StreakState(1, 1, day);
        if (prev.lastDay().equals(day)) return prev;
        int current = prev.lastDay().equals(IstDays.addDays(day, -1)) ? prev.current() + 1 : 1;
        return new StreakState(current, Math.max(prev.best(), current), day);
    }
}
