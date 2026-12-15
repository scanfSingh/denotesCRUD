package com.denotes.api.subjects;

import static com.denotes.api.common.Ids.iso;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.bson.Document;

/** Same fields as the Next.js `Subject`; description and color default as `||` does, source only when "cv". */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record SubjectDto(
        @JsonProperty("_id") String id,
        String title,
        String description,
        String color,
        String source,
        String createdAt,
        String updatedAt) {

    static final String DEFAULT_COLOR = "#6366f1";

    public static SubjectDto from(Document d) {
        return new SubjectDto(
                d.getObjectId("_id").toHexString(),
                d.get("title") == null ? null : d.get("title").toString(),
                orDefault(d.get("description"), ""),
                orDefault(d.get("color"), DEFAULT_COLOR),
                "cv".equals(d.get("source")) ? "cv" : null,
                iso(d.get("createdAt")),
                iso(d.get("updatedAt")));
    }

    private static String orDefault(Object o, String fallback) {
        return o == null || o.toString().isEmpty() ? fallback : o.toString();
    }
}
