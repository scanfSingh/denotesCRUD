package com.denotes.api.topics;

/** Absent (null) vs "" matters for update: absent = unchanged, "" = clear. */
public record TopicRequest(String title, String description, String parentTopicId, String subjectId) {}
