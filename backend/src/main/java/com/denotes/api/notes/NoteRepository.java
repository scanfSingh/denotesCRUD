package com.denotes.api.notes;

import java.util.List;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;

/** Every method is scoped by userId. */
public interface NoteRepository {

    ObjectId insert(ObjectId userId, String title, String content, String summary, String transcription, String topicId);

    List<Document> findAll(ObjectId userId);

    Optional<Document> findById(ObjectId userId, ObjectId id);

    /** Sets title, content, summary, topicId (may be null) and updatedAt; true when a note matched. */
    boolean update(ObjectId userId, ObjectId id, String title, String content, String summary, String topicId);

    /** Returns true when a note was deleted. */
    boolean delete(ObjectId userId, ObjectId id);
}
