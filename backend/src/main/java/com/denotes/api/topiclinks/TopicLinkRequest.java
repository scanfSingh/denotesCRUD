package com.denotes.api.topiclinks;

/** Raw ids as sent by Next. Java never compares them to each other (the self-link guard stays in Next). */
public record TopicLinkRequest(String topicId, String linkedTopicId) {}
