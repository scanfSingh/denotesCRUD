package com.denotes.api.topiclinks;

/** Raw ids as sent by Next. {@link TopicLinkService#link} rejects a self-link after parsing them. */
public record TopicLinkRequest(String topicId, String linkedTopicId) {}
