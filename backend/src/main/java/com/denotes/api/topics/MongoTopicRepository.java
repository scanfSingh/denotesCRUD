package com.denotes.api.topics;

import static com.mongodb.client.model.Filters.and;
import static com.mongodb.client.model.Filters.eq;

import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.Sorts;
import com.mongodb.client.model.Updates;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Repository;

/** Raw Document access so stored BSON types match what the Next.js app writes (no _class field). */
@Repository
public class MongoTopicRepository implements TopicRepository {

    static final String COLLECTION = "topics";
    private final MongoDatabase db;

    public MongoTopicRepository(MongoDatabase db) {
        this.db = db;
    }

    private MongoCollection<Document> topics() {
        return db.getCollection(COLLECTION);
    }

    @Override
    public ObjectId insert(ObjectId userId, String title, String description, String parentTopicId, String subjectId) {
        Date now = new Date();
        Document doc = new Document("title", title)
                .append("description", description)
                .append("linkedTopics", new ArrayList<ObjectId>())
                .append("userId", userId)
                .append("createdAt", now)
                .append("updatedAt", now);
        if (parentTopicId != null) doc.append("parentTopicId", parentTopicId);
        if (subjectId != null) doc.append("subjectId", subjectId);
        topics().insertOne(doc);
        return doc.getObjectId("_id");
    }

    @Override
    public List<Document> findAll(ObjectId userId) {
        return topics().find(eq("userId", userId)).sort(Sorts.descending("createdAt")).into(new ArrayList<>());
    }

    @Override
    public Optional<Document> findById(ObjectId userId, ObjectId id) {
        return Optional.ofNullable(topics().find(and(eq("_id", id), eq("userId", userId))).first());
    }

    @Override
    public boolean update(ObjectId userId, ObjectId id, Map<String, Object> set) {
        List<Bson> sets = new ArrayList<>();
        set.forEach((k, v) -> sets.add(Updates.set(k, v)));
        return topics().updateOne(and(eq("_id", id), eq("userId", userId)), Updates.combine(sets))
                .getMatchedCount() > 0;
    }

    @Override
    public void pullLinkedTopic(ObjectId userId, ObjectId id) {
        topics().updateMany(and(eq("userId", userId), eq("linkedTopics", id)), Updates.pull("linkedTopics", id));
    }

    @Override
    public void unsetParentReferences(ObjectId userId, ObjectId id) {
        // Parity with the Next.js app: parentTopicId is stored as a string but matched as an ObjectId,
        // so this is a no-op today. Deliberately not fixed in this change; do not "correct" it silently.
        topics().updateMany(and(eq("userId", userId), eq("parentTopicId", id)), Updates.unset("parentTopicId"));
    }

    @Override
    public boolean delete(ObjectId userId, ObjectId id) {
        return topics().deleteOne(and(eq("_id", id), eq("userId", userId))).getDeletedCount() > 0;
    }
}
