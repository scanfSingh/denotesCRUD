package com.denotes.api.topiclinks;

import org.bson.types.ObjectId;

/** Every method is scoped by userId. */
public interface TopicLinkRepository {

    /** True when the topic exists and belongs to the user. */
    boolean owns(ObjectId userId, ObjectId topicId);

    /** {@code $addToSet} linked into the topic's linkedTopics; filter is _id plus userId. */
    void addLink(ObjectId userId, ObjectId topicId, ObjectId linkedTopicId);

    /** {@code $pull} linked from the topic's linkedTopics; filter is _id plus userId, so foreign topics are untouched. */
    void removeLink(ObjectId userId, ObjectId topicId, ObjectId linkedTopicId);
}
