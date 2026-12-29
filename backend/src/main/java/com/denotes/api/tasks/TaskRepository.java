package com.denotes.api.tasks;

import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;

/** Every method is scoped by userId, except {@link #exists(ObjectId)}, the projection-only 404-vs-409 probe. */
public interface TaskRepository {

    /** Stores assignedTo/assignedToName only when assignedTo is non-null and deadline only when non-null. */
    ObjectId insert(ObjectId userId, String title, String description, String createdByName, ObjectId assignedTo,
                    String assignedToName, Date deadline);

    /** Tasks where userId, createdBy or assignedTo equals the caller, sorted createdAt descending. */
    List<Document> findAll(ObjectId userId);

    /** The task when userId, createdBy or assignedTo equals the caller (assignee only when asked). */
    Optional<Document> findAccessible(ObjectId userId, ObjectId id, boolean includeAssignee);

    /** Existence of any task with this id; returns no data. Used only after a scoped miss. */
    boolean exists(ObjectId id);

    /**
     * Sets title, description, completed, updatedAt (plus assignedTo/assignedToName and deadline when given) and
     * unsets assignedTo/assignedToName when assignedTo is null and deadline when null. A null assignedToName
     * with an assignedTo leaves the stored name. The filter is _id plus the userId/createdBy/assignedTo
     * {@code $or}. True when a task matched.
     */
    boolean update(ObjectId userId, ObjectId id, String title, String description, boolean completed,
                   ObjectId assignedTo, String assignedToName, Date deadline);

    /**
     * Sets title, description, completed, updatedAt and sets or unsets deadline; never touches the assignment.
     * The filter is _id plus assignedTo equal to the caller. True when a task matched.
     */
    boolean updateAsAssignee(ObjectId userId, ObjectId id, String title, String description, boolean completed,
                             Date deadline);

    /** Sets only completed and updatedAt; same filter as update. */
    boolean setCompleted(ObjectId userId, ObjectId id, boolean completed);

    /** Filter is _id plus the userId/createdBy {@code $or}. True when a task was deleted. */
    boolean delete(ObjectId userId, ObjectId id);
}
