package com.denotes.api.dailypractice;

import static com.mongodb.client.model.Filters.and;
import static com.mongodb.client.model.Filters.eq;

import com.denotes.api.dailypractice.Streaks.StreakState;
import com.denotes.api.error.ApiException;
import com.mongodb.ErrorCategory;
import com.mongodb.MongoCommandException;
import com.mongodb.MongoWriteException;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.FindOneAndUpdateOptions;
import com.mongodb.client.model.Projections;
import com.mongodb.client.model.ReturnDocument;
import com.mongodb.client.model.Sorts;
import com.mongodb.client.model.UpdateOptions;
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
public class MongoDailyPracticeRepository implements DailyPracticeRepository {

    static final String DAYS = "dailyPractice";
    static final String STREAKS = "dailyPracticeStreaks";
    static final String TOPICS = "topics";
    static final String SESSIONS = "interviewSessions";
    private static final int DUPLICATE_KEY = 11000;

    private final MongoDatabase db;

    public MongoDailyPracticeRepository(MongoDatabase db) {
        this.db = db;
    }

    private MongoCollection<Document> days() {
        return db.getCollection(DAYS);
    }

    @Override
    public Optional<Document> findDay(ObjectId userId, String day) {
        return Optional.ofNullable(days().find(and(eq("userId", userId), eq("day", day))).first());
    }

    @Override
    public Document assignDay(ObjectId userId, String day, String topic, String question) {
        try {
            Document doc = days().findOneAndUpdate(
                    and(eq("userId", userId), eq("day", day)),
                    Updates.setOnInsert(new Document("userId", userId)
                            .append("day", day)
                            .append("topic", topic)
                            .append("question", question)
                            .append("status", "assigned")
                            .append("createdAt", new Date())),
                    new FindOneAndUpdateOptions().upsert(true).returnDocument(ReturnDocument.AFTER));
            if (doc != null) return doc;
        } catch (MongoCommandException e) {
            // Concurrent first views race on the unique (userId, day) index; the winner's doc is the answer.
            if (e.getErrorCode() != DUPLICATE_KEY) throw e;
        } catch (MongoWriteException e) {
            if (e.getError().getCategory() != ErrorCategory.DUPLICATE_KEY) throw e;
        }
        return findDay(userId, day).orElseThrow(() -> new ApiException(500, "Failed to assign daily practice"));
    }

    @Override
    public Optional<StreakState> findStreak(ObjectId userId) {
        Document d = db.getCollection(STREAKS).find(eq("_id", userId)).first();
        if (d == null) return Optional.empty();
        return Optional.of(new StreakState(num(d.get("current")), num(d.get("best")),
                d.get("lastDay") == null ? "" : d.get("lastDay").toString()));
    }

    @Override
    public Optional<Document> completeDay(ObjectId userId, String day, String answer, int score, String feedback) {
        Document doc = days().findOneAndUpdate(
                and(eq("userId", userId), eq("day", day), eq("status", "assigned")),
                Updates.combine(
                        Updates.set("status", "completed"),
                        Updates.set("answer", answer),
                        Updates.set("score", score),
                        Updates.set("feedback", feedback),
                        Updates.set("completedAt", new Date())),
                new FindOneAndUpdateOptions().returnDocument(ReturnDocument.AFTER));
        return Optional.ofNullable(doc);
    }

    @Override
    public void upsertStreak(ObjectId userId, StreakState s) {
        db.getCollection(STREAKS).updateOne(
                eq("_id", userId),
                Updates.combine(
                        Updates.set("current", s.current()),
                        Updates.set("best", s.best()),
                        Updates.set("lastDay", s.lastDay()),
                        Updates.set("updatedAt", new Date())),
                new UpdateOptions().upsert(true));
    }

    @Override
    public List<String> cvTopicTitles(ObjectId userId) {
        List<String> out = new ArrayList<>();
        for (Document d : db.getCollection(TOPICS)
                .find(and(eq("userId", userId), eq("source", "cv")))
                .projection(Projections.include("title", "cvKey"))
                .sort(Sorts.ascending("_id"))) {
            if (d.get("cvKey") instanceof String key && !key.isEmpty()) out.add(text(d.get("title")));
        }
        return out;
    }

    @Override
    public List<String> topicTitles(ObjectId userId) {
        List<String> out = new ArrayList<>();
        for (Document d : db.getCollection(TOPICS)
                .find(eq("userId", userId))
                .projection(Projections.include("title"))) {
            out.add(text(d.get("title")));
        }
        return out;
    }

    @Override
    public String latestRole(ObjectId userId) {
        Document d = db.getCollection(SESSIONS)
                .find(eq("userId", userId))
                .projection(Projections.include("role"))
                .sort(Sorts.descending("createdAt"))
                .limit(1)
                .first();
        return d != null && d.get("role") instanceof String r && !r.isEmpty() ? r : null;
    }

    private static String text(Object o) {
        return o == null ? "" : o.toString();
    }

    private static int num(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }
}
