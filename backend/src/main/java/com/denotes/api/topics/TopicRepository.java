package com.denotes.api.topics;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;

/** Every method is scoped by userId. */
public interface TopicRepository {

    ObjectId insert(ObjectId userId, String title, String description, String parentTopicId, String subjectId);

    List<Document> findAll(ObjectId userId);

    Optional<Document> findById(ObjectId userId, ObjectId id);

    /** Applies $set; returns true when a topic matched. */
    boolean update(ObjectId userId, ObjectId id, Map<String, Object> set);

    /** Topics (_id, source, cvKey only) whose parentTopicId is one of the ids, in string or ObjectId form. */
    List<Document> findChildren(ObjectId userId, List<ObjectId> parentIds);

    /** Removes the ids from the linkedTopics of the user's topics. */
    void pullLinkedTopics(ObjectId userId, List<ObjectId> ids);

    /** Deletes the user's notes attached to any of the topics. */
    void deleteNotes(ObjectId userId, List<ObjectId> ids);

    /** Removes the ids from the topicIds of shares made by the user. */
    void pullSharedTopics(ObjectId userId, List<ObjectId> ids);

    /** Returns the number of topics deleted. */
    long deleteMany(ObjectId userId, List<ObjectId> ids);

    /** Returns true when a topic was deleted. */
    boolean delete(ObjectId userId, ObjectId id);
}
