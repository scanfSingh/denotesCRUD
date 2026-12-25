package com.denotes.api.topics;

import static com.mongodb.client.model.Filters.and;
import static com.mongodb.client.model.Filters.eq;
import static com.mongodb.client.model.Filters.in;

import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.Projections;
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
    static final String NOTES = "notes";
    static final String SHARED_TOPICS = "sharedTopics";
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
    public List<Document> findChildren(ObjectId userId, List<ObjectId> parentIds) {
        return topics().find(and(eq("userId", userId), in("parentTopicId", idForms(parentIds))))
                .projection(Projections.include("source", "cvKey"))
                .into(new ArrayList<>());
    }

    @Override
    public void pullLinkedTopics(ObjectId userId, List<ObjectId> ids) {
        topics().updateMany(and(eq("userId", userId), in("linkedTopics", ids)), Updates.pullAll("linkedTopics", ids));
    }

    @Override
    public void deleteNotes(ObjectId userId, List<ObjectId> ids) {
        db.getCollection(NOTES).deleteMany(and(eq("userId", userId), in("topicId", idForms(ids))));
    }

    @Override
    public void pullSharedTopics(ObjectId userId, List<ObjectId> ids) {
        db.getCollection(SHARED_TOPICS)
                .updateMany(and(eq("sharedBy", userId), in("topicIds", ids)), Updates.pullAll("topicIds", ids));
    }

    @Override
    public long deleteMany(ObjectId userId, List<ObjectId> ids) {
        return topics().deleteMany(and(eq("userId", userId), in("_id", ids))).getDeletedCount();
    }

    /** parentTopicId and notes.topicId are stored as strings; legacy documents may hold ObjectIds. */
    private static List<Object> idForms(List<ObjectId> ids) {
        List<Object> forms = new ArrayList<>(ids.size() * 2);
        ids.forEach(id -> forms.add(id.toHexString()));
        forms.addAll(ids);
        return forms;
    }

    @Override
    public boolean delete(ObjectId userId, ObjectId id) {
        return topics().deleteOne(and(eq("_id", id), eq("userId", userId))).getDeletedCount() > 0;
    }
}
