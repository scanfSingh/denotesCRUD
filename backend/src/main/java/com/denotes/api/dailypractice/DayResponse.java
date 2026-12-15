package com.denotes.api.dailypractice;

import com.denotes.api.dailypractice.Streaks.StreakState;
import com.fasterxml.jackson.annotation.JsonInclude;

/** {@code streak} is serialized as null when there is none; {@code won} only on complete. */
public record DayResponse(DayView day, StreakState streak, @JsonInclude(JsonInclude.Include.NON_NULL) Boolean won) {}
