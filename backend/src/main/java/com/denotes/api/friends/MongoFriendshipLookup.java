package com.denotes.api.friends;

import com.mongodb.client.MongoDatabase;
import java.util.List;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Repository;

@Repository
public class MongoFriendshipLookup implements FriendshipLookup {

    static final String COLLECTION = "friendRequests";
    private final MongoDatabase db;

    public MongoFriendshipLookup(MongoDatabase db) {
        this.db = db;
    }

    @Override
    public boolean areAcceptedFriends(ObjectId caller, ObjectId other) {
        Document filter = new Document("$or", List.of(
                new Document("from", caller).append("to", other).append("status", "accepted"),
                new Document("to", caller).append("from", other).append("status", "accepted")));
        return db.getCollection(COLLECTION).find(filter).limit(1).first() != null;
    }
}
