package com.denotes.api.tasks;

import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.Filters;
import com.mongodb.client.model.Projections;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Repository;

/** Read-only lookup of the two fields needed for display names and the assignment email: name and email. */
@Repository
public class UserNameLookup {

    static final String COLLECTION = "users";

    /** A users document reduced to name and email; either may be null. */
    public record UserInfo(String name, String email) {}

    private final MongoDatabase db;

    public UserNameLookup(MongoDatabase db) {
        this.db = db;
    }

    public Optional<UserInfo> find(ObjectId id) {
        Document d = db.getCollection(COLLECTION).find(Filters.eq("_id", id))
                .projection(Projections.include("name", "email")).first();
        return Optional.ofNullable(d).map(UserNameLookup::info);
    }

    /** One {@code $in} query for the distinct ids; ids with no document are absent from the result. */
    public Map<ObjectId, UserInfo> findAll(Collection<ObjectId> ids) {
        Map<ObjectId, UserInfo> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        for (Document d : db.getCollection(COLLECTION).find(Filters.in("_id", ids))
                .projection(Projections.include("name", "email"))) {
            out.put(d.getObjectId("_id"), info(d));
        }
        return out;
    }

    private static UserInfo info(Document d) {
        return new UserInfo(d.get("name") instanceof String s ? s : null, d.get("email") instanceof String s ? s : null);
    }
}
