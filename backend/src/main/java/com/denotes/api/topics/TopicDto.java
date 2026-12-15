package com.denotes.api.topics;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.Date;
import java.util.List;
import org.bson.Document;

/** Same fields as the Next.js `Topic`; ISO dates, absent optionals omitted. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TopicDto(
        @JsonProperty("_id") String id,
        String title,
        String description,
        List<String> linkedTopics,
        String parentTopicId,
        String subjectId,
        String source,
        String cvKey,
        String createdAt,
        String updatedAt) {

    public static TopicDto from(Document d) {
        List<?> linked = d.get("linkedTopics") instanceof List<?> l ? l : List.of();
        boolean cv = "cv".equals(d.get("source"));
        return new TopicDto(
                d.getObjectId("_id").toHexString(),
                d.getString("title"),
                d.getString("description") == null ? "" : d.getString("description"),
                linked.stream().map(Object::toString).toList(),
                str(d.get("parentTopicId")),
                str(d.get("subjectId")),
                cv ? "cv" : null,
                cv ? d.getString("cvKey") : null,
                iso(d.get("createdAt")),
                iso(d.get("updatedAt")));
    }

    private static String str(Object o) {
        return o == null ? null : o.toString();
    }

    private static String iso(Object o) {
        return o instanceof Date dt ? dt.toInstant().toString() : null;
    }
}
