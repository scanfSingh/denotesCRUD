package com.denotes.api.topiclinks;

import static com.mongodb.client.model.Filters.and;
import static com.mongodb.client.model.Filters.eq;

import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.Updates;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Repository;

@Repository
public class MongoTopicLinkRepository implements TopicLinkRepository {

    static final String COLLECTION = "topics";
    private final MongoDatabase db;

    public MongoTopicLinkRepository(MongoDatabase db) {
        this.db = db;
    }

    private MongoCollection<Document> topics() {
        return db.getCollection(COLLECTION);
    }

    @Override
    public boolean owns(ObjectId userId, ObjectId topicId) {
        return topics().find(and(eq("_id", topicId), eq("userId", userId))).first() != null;
    }

    @Override
    public void addLink(ObjectId userId, ObjectId topicId, ObjectId linkedTopicId) {
        topics().updateOne(and(eq("_id", topicId), eq("userId", userId)),
                Updates.addToSet("linkedTopics", linkedTopicId));
    }

    @Override
    public void removeLink(ObjectId userId, ObjectId topicId, ObjectId linkedTopicId) {
        topics().updateOne(and(eq("_id", topicId), eq("userId", userId)),
                Updates.pull("linkedTopics", linkedTopicId));
    }
}
