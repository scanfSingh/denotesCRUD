package com.denotes.api.dailypractice;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.bson.Document;

/** What Next needs to render a day. {@code answer} is never returned; score/feedback only on completed days. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record DayView(String day, String topic, String question, String status, Integer score, String feedback) {

    static DayView from(Document d) {
        boolean completed = "completed".equals(d.get("status"));
        return new DayView(
                str(d.get("day")),
                str(d.get("topic")),
                str(d.get("question")),
                str(d.get("status")),
                completed && d.get("score") instanceof Number n ? n.intValue() : null,
                completed && d.get("feedback") != null ? d.get("feedback").toString() : null);
    }

    private static String str(Object o) {
        return o == null ? "" : o.toString();
    }
}
