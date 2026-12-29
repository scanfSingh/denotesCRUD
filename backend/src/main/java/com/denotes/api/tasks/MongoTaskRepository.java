package com.denotes.api.tasks;

import static com.mongodb.client.model.Filters.and;
import static com.mongodb.client.model.Filters.eq;
import static com.mongodb.client.model.Filters.or;

import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.Projections;
import com.mongodb.client.model.Sorts;
import com.mongodb.client.model.Updates;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Repository;

/** Raw Document access so stored BSON types match what the Next.js app writes (no _class field). */
@Repository
public class MongoTaskRepository implements TaskRepository {

    static final String COLLECTION = "tasks";
    private final MongoDatabase db;

    public MongoTaskRepository(MongoDatabase db) {
        this.db = db;
    }

    private MongoCollection<Document> tasks() {
        return db.getCollection(COLLECTION);
    }

    private static Bson participant(ObjectId userId) {
        return or(eq("userId", userId), eq("createdBy", userId), eq("assignedTo", userId));
    }

    private static Bson owner(ObjectId userId) {
        return or(eq("userId", userId), eq("createdBy", userId));
    }

    @Override
    public ObjectId insert(ObjectId userId, String title, String description, String createdByName,
                           ObjectId assignedTo, String assignedToName, Date deadline) {
        Date now = new Date();
        Document doc = new Document("title", title)
                .append("description", description)
                .append("completed", false)
                .append("userId", userId)
                .append("createdBy", userId)
                .append("createdByName", createdByName)
                .append("createdAt", now)
                .append("updatedAt", now);
        if (assignedTo != null) {
            doc.append("assignedTo", assignedTo).append("assignedToName", assignedToName);
        }
        if (deadline != null) doc.append("deadline", deadline);
        tasks().insertOne(doc);
        return doc.getObjectId("_id");
    }

    @Override
    public List<Document> findAll(ObjectId userId) {
        return tasks().find(participant(userId)).sort(Sorts.descending("createdAt")).into(new ArrayList<>());
    }

    @Override
    public Optional<Document> findAccessible(ObjectId userId, ObjectId id, boolean includeAssignee) {
        Bson scope = includeAssignee ? participant(userId) : owner(userId);
        return Optional.ofNullable(tasks().find(and(eq("_id", id), scope)).first());
    }

    @Override
    public boolean exists(ObjectId id) {
        return tasks().find(eq("_id", id)).projection(Projections.include("_id")).first() != null;
    }

    @Override
    public boolean update(ObjectId userId, ObjectId id, String title, String description, boolean completed,
                          ObjectId assignedTo, String assignedToName, Date deadline) {
        List<Bson> updates = new ArrayList<>();
        updates.add(Updates.set("title", title));
        updates.add(Updates.set("description", description));
        updates.add(Updates.set("completed", completed));
        updates.add(Updates.set("updatedAt", new Date()));
        if (assignedTo != null) {
            updates.add(Updates.set("assignedTo", assignedTo));
            if (assignedToName != null) updates.add(Updates.set("assignedToName", assignedToName));
        }
        if (deadline != null) updates.add(Updates.set("deadline", deadline));
        // Updates.combine merges every unset into one $unset document.
        if (assignedTo == null) {
            updates.add(Updates.unset("assignedTo"));
            updates.add(Updates.unset("assignedToName"));
        }
        if (deadline == null) updates.add(Updates.unset("deadline"));
        return tasks().updateOne(and(eq("_id", id), participant(userId)), Updates.combine(updates))
                .getMatchedCount() > 0;
    }

    @Override
    public boolean updateAsAssignee(ObjectId userId, ObjectId id, String title, String description, boolean completed,
                                    Date deadline) {
        List<Bson> updates = new ArrayList<>();
        updates.add(Updates.set("title", title));
        updates.add(Updates.set("description", description));
        updates.add(Updates.set("completed", completed));
        updates.add(Updates.set("updatedAt", new Date()));
        updates.add(deadline != null ? Updates.set("deadline", deadline) : Updates.unset("deadline"));
        return tasks().updateOne(and(eq("_id", id), eq("assignedTo", userId)), Updates.combine(updates))
                .getMatchedCount() > 0;
    }

    @Override
    public boolean setCompleted(ObjectId userId, ObjectId id, boolean completed) {
        return tasks().updateOne(and(eq("_id", id), participant(userId)),
                        Updates.combine(Updates.set("completed", completed), Updates.set("updatedAt", new Date())))
                .getMatchedCount() > 0;
    }

    @Override
    public boolean delete(ObjectId userId, ObjectId id) {
        return tasks().deleteOne(and(eq("_id", id), owner(userId))).getDeletedCount() > 0;
    }
}
