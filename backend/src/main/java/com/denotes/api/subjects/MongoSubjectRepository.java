package com.denotes.api.subjects;

import static com.mongodb.client.model.Filters.and;
import static com.mongodb.client.model.Filters.eq;

import com.denotes.api.error.ApiException;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.Sorts;
import com.mongodb.client.model.Updates;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Repository;

/** Raw Document access so stored BSON types match what the Next.js app writes (no _class field). */
@Repository
public class MongoSubjectRepository implements SubjectRepository {

    static final String COLLECTION = "subjects";
    static final String TOPICS = "topics";
    private final MongoDatabase db;

    public MongoSubjectRepository(MongoDatabase db) {
        this.db = db;
    }

    private MongoCollection<Document> subjects() {
        return db.getCollection(COLLECTION);
    }

    @Override
    public ObjectId insert(ObjectId userId, String title, String description, String color) {
        Date now = new Date();
        Document doc = new Document("title", title)
                .append("description", description)
                .append("color", color)
                .append("userId", userId)
                .append("createdAt", now)
                .append("updatedAt", now);
        subjects().insertOne(doc);
        return doc.getObjectId("_id");
    }

    @Override
    public List<Document> findAll(ObjectId userId) {
        return subjects().find(eq("userId", userId)).sort(Sorts.ascending("title")).into(new ArrayList<>());
    }

    @Override
    public Optional<Document> findById(ObjectId userId, ObjectId id) {
        return Optional.ofNullable(subjects().find(and(eq("_id", id), eq("userId", userId))).first());
    }

    @Override
    public boolean update(ObjectId userId, ObjectId id, String title, String description, String color) {
        return subjects().updateOne(and(eq("_id", id), eq("userId", userId)),
                        Updates.combine(
                                Updates.set("title", title),
                                Updates.set("description", description),
                                Updates.set("color", color),
                                Updates.set("updatedAt", new Date())))
                .getMatchedCount() > 0;
    }

    @Override
    public boolean deleteSubject(ObjectId userId, String rawId) {
        // Same order as the Next.js action: unset on the user's topics first, before validating or deleting.
        db.getCollection(TOPICS).updateMany(
                and(eq("userId", userId), eq("subjectId", rawId)),
                Updates.unset("subjectId"));
        if (rawId == null || !ObjectId.isValid(rawId)) {
            throw new ApiException(400, "Invalid id");
        }
        return subjects().deleteOne(and(eq("_id", new ObjectId(rawId)), eq("userId", userId))).getDeletedCount() > 0;
    }
}
