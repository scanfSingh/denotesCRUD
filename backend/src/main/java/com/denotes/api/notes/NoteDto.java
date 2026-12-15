package com.denotes.api.notes;

import static com.denotes.api.common.Ids.iso;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.bson.Document;

/** Same fields as the Next.js `Note`; ISO dates, text defaults to "", topicId omitted when null. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record NoteDto(
        @JsonProperty("_id") String id,
        String title,
        String content,
        String summary,
        String transcription,
        String topicId,
        String createdAt,
        String updatedAt) {

    public static NoteDto from(Document d) {
        return new NoteDto(
                d.getObjectId("_id").toHexString(),
                d.getString("title"),
                str(d.get("content")),
                str(d.get("summary")),
                str(d.get("transcription")),
                d.get("topicId") == null ? null : d.get("topicId").toString(),
                iso(d.get("createdAt")),
                iso(d.get("updatedAt")));
    }

    private static String str(Object o) {
        return o == null ? "" : o.toString();
    }
}
