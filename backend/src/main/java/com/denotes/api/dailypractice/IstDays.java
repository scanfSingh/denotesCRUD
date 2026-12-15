package com.denotes.api.dailypractice;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;

/** Port of lib/dailyPractice/istDay.ts. IST is UTC+5:30 with no DST, so a fixed offset is exact. */
final class IstDays {

    private static final Duration IST_OFFSET = Duration.ofMinutes(330);

    private IstDays() {}

    /** {@code YYYY-MM-DD} of the instant in IST. */
    static String dayKey(Instant instant) {
        return LocalDate.ofInstant(instant.plus(IST_OFFSET), ZoneOffset.UTC).toString();
    }

    /** ASCII {@code YYYY-MM-DD} that is a real calendar date. */
    static boolean isDayKey(String s) {
        if (s == null || s.length() != 10) return false;
        for (int i = 0; i < 10; i++) {
            char c = s.charAt(i);
            boolean digit = c >= '0' && c <= '9';
            if (i == 4 || i == 7 ? c != '-' : !digit) return false;
        }
        try {
            LocalDate.parse(s);
            return true;
        } catch (DateTimeParseException e) {
            return false;
        }
    }

    static String addDays(String day, long n) {
        return LocalDate.parse(day).plusDays(n).toString();
    }

    /** True when {@code day} is within {@code maxDays} (either side) of the IST day of {@code now}. */
    static boolean within(String day, Instant now, long maxDays) {
        long diff = ChronoUnit.DAYS.between(LocalDate.parse(dayKey(now)), LocalDate.parse(day));
        return Math.abs(diff) <= maxDays;
    }
}
