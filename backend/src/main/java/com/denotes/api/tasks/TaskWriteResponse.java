package com.denotes.api.tasks;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

/** Create returns {@code id}; update returns neither id nor notify unless a notification is due. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TaskWriteResponse(String id, @JsonProperty("notify") Notify notification) {

    /** Data Next needs to send the assignment email. Never logged. */
    public record Notify(String to, String toName, String fromName) {}
}
