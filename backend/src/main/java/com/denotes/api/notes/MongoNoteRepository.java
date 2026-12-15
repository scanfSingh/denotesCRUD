package com.denotes.api.notes;

import static com.mongodb.client.model.Filters.and;
import static com.mongodb.client.model.Filters.eq;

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
public class MongoNoteRepository implements NoteRepository {

    static final String COLLECTION = "notes";
    private final MongoDatabase db;

    public MongoNoteRepository(MongoDatabase db) {
        this.db = db;
    }

    private MongoCollection<Document> notes() {
        return db.getCollection(COLLECTION);
    }

    @Override
    public ObjectId insert(ObjectId userId, String title, String content, String summary, String transcription,
                           String topicId) {
        Date now = new Date();
        Document doc = new Document("title", title)
                .append("content", content)
                .append("summary", summary)
                .append("transcription", transcription)
                .append("userId", userId)
                .append("createdAt", now)
                .append("updatedAt", now);
        if (topicId != null) doc.append("topicId", topicId);
        notes().insertOne(doc);
        return doc.getObjectId("_id");
    }

    @Override
    public List<Document> findAll(ObjectId userId) {
        return notes().find(eq("userId", userId)).sort(Sorts.descending("createdAt")).into(new ArrayList<>());
    }

    @Override
    public Optional<Document> findById(ObjectId userId, ObjectId id) {
        return Optional.ofNullable(notes().find(and(eq("_id", id), eq("userId", userId))).first());
    }

    @Override
    public boolean update(ObjectId userId, ObjectId id, String title, String content, String summary, String topicId) {
        return notes().updateOne(and(eq("_id", id), eq("userId", userId)),
                        Updates.combine(
                                Updates.set("title", title),
                                Updates.set("content", content),
                                Updates.set("summary", summary),
                                Updates.set("topicId", topicId),
                                Updates.set("updatedAt", new Date())))
                .getMatchedCount() > 0;
    }

    @Override
    public boolean delete(ObjectId userId, ObjectId id) {
        return notes().deleteOne(and(eq("_id", id), eq("userId", userId))).getDeletedCount() > 0;
    }
}
