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

    void pullLinkedTopic(ObjectId userId, ObjectId id);

    void unsetParentReferences(ObjectId userId, ObjectId id);

    /** Returns true when a topic was deleted. */
    boolean delete(ObjectId userId, ObjectId id);
}
