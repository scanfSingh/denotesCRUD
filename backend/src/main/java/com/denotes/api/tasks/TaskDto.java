package com.denotes.api.tasks;

import static com.denotes.api.common.Ids.iso;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

/** Same fields as the Next.js `Task`. description is returned as stored (no default); absent fields are omitted. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TaskDto(
        @JsonProperty("_id") String id,
        String title,
        String description,
        Boolean completed,
        String assignedTo,
        String assignedToName,
        String createdBy,
        String createdByName,
        String deadline,
        String createdAt,
        String updatedAt) {

    static TaskDto from(org.bson.Document d, String createdByName, String assignedToName) {
        Object createdBy = d.get("createdBy") != null ? d.get("createdBy") : d.get("userId");
        return new TaskDto(
                d.getObjectId("_id").toHexString(),
                str(d.get("title")),
                str(d.get("description")),
                d.get("completed") instanceof Boolean b ? b : null,
                str(d.get("assignedTo")),
                assignedToName,
                str(createdBy),
                createdByName,
                iso(d.get("deadline")),
                iso(d.get("createdAt")),
                iso(d.get("updatedAt")));
    }

    private static String str(Object o) {
        return o == null ? null : o.toString();
    }
}
