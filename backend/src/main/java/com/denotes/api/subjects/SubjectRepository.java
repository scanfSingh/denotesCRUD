package com.denotes.api.subjects;

import java.util.List;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;

/** Every method is scoped by userId. */
public interface SubjectRepository {

    ObjectId insert(ObjectId userId, String title, String description, String color);

    /** Sorted by title ascending by MongoDB (binary order, no collation, no tiebreak). */
    List<Document> findAll(ObjectId userId);

    Optional<Document> findById(ObjectId userId, ObjectId id);

    /** Sets title, description, color and updatedAt only; true when a subject matched. */
    boolean update(ObjectId userId, ObjectId id, String title, String description, String color);

    /**
     * Unsets {@code subjectId} (matched as the raw string) on the user's topics first, then deletes the subject.
     * A missing subject still unsets and returns false; a raw id that is not 24-hex unsets and then throws 400.
     */
    boolean deleteSubject(ObjectId userId, String rawId);
}
