package com.denotes.api.dailypractice;

import static org.junit.jupiter.api.Assertions.*;

import com.denotes.api.dailypractice.Streaks.StreakState;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class StreaksAndDaysVectorsTest {

    private static StreakState state(JsonNode n) {
        return n == null || n.isNull() ? null
                : new StreakState(n.get("current").asInt(), n.get("best").asInt(), n.get("lastDay").asText());
    }

    @Test void istDayKeyMatches() {
        for (JsonNode v : Vectors.root().get("istDayKey")) {
            assertEquals(v.get("expected").asText(), IstDays.dayKey(Instant.parse(v.get("instant").asText())),
                    v.get("instant").asText());
        }
    }

    @Test void addDaysMatches() {
        for (JsonNode v : Vectors.root().get("addDays")) {
            assertEquals(v.get("expected").asText(), IstDays.addDays(v.get("day").asText(), v.get("n").asLong()));
        }
    }

    @Test void nextStreakMatches() {
        for (JsonNode v : Vectors.root().get("streaks")) {
            assertEquals(state(v.get("expected")), Streaks.next(state(v.get("prev")), v.get("day").asText()), v.toString());
        }
    }

    @Test void isDayKeyAndWindow() {
        assertTrue(IstDays.isDayKey("2028-02-29"));
        assertFalse(IstDays.isDayKey("2026-02-29"));
        assertFalse(IstDays.isDayKey("2026-2-09"));
        assertFalse(IstDays.isDayKey("2026-02-3٠"));
        assertFalse(IstDays.isDayKey(null));
        Instant now = Instant.parse("2026-12-15T12:00:00Z");
        assertTrue(IstDays.within("2026-12-13", now, 2));
        assertTrue(IstDays.within("2026-12-17", now, 2));
        assertFalse(IstDays.within("2026-12-12", now, 2));
        assertFalse(IstDays.within("2026-12-18", now, 2));
    }
}
