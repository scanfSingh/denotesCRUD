package com.denotes.api.dailypractice;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.denotes.api.dailypractice.Streaks.StreakState;
import com.denotes.api.error.ApiException;
import com.mongodb.ErrorCategory;
import com.mongodb.MongoClientSettings;
import com.mongodb.MongoCommandException;
import com.mongodb.MongoWriteException;
import com.mongodb.ServerAddress;
import com.mongodb.WriteError;
import com.mongodb.client.FindIterable;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.FindOneAndUpdateOptions;
import com.mongodb.client.model.ReturnDocument;
import com.mongodb.client.model.UpdateOptions;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.bson.BsonDocument;
import org.bson.BsonInt32;
import org.bson.BsonString;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

@SuppressWarnings({"unchecked", "rawtypes"})
class MongoDailyPracticeRepositoryTest {
    MongoCollection<Document> days = mock(MongoCollection.class);
    MongoCollection<Document> streaks = mock(MongoCollection.class);
    MongoCollection<Document> topics = mock(MongoCollection.class);
    MongoCollection<Document> sessions = mock(MongoCollection.class);
    MongoDailyPracticeRepository repo;
    final ObjectId user = new ObjectId("507f1f77bcf86cd799439011");
    final String day = "2026-12-15";

    @BeforeEach void setUp() {
        MongoDatabase db = mock(MongoDatabase.class);
        when(db.getCollection("dailyPractice")).thenReturn(days);
        when(db.getCollection("dailyPracticeStreaks")).thenReturn(streaks);
        when(db.getCollection("topics")).thenReturn(topics);
        when(db.getCollection("interviewSessions")).thenReturn(sessions);
        repo = new MongoDailyPracticeRepository(db);
    }

    private static BsonDocument bson(Bson b) {
        BsonDocument d = b.toBsonDocument(BsonDocument.class, MongoClientSettings.getDefaultCodecRegistry());
        if (d.containsKey("$and")) {
            BsonDocument flat = new BsonDocument();
            d.getArray("$and").forEach(e -> flat.putAll(e.asDocument()));
            return flat;
        }
        return d;
    }

    private static MongoCommandException dupCommand() {
        return new MongoCommandException(new BsonDocument("code", new BsonInt32(11000)).append("errmsg", new BsonString("dup")),
                new ServerAddress());
    }

    private static MongoWriteException dupWrite() {
        return new MongoWriteException(new WriteError(11000, "dup", new BsonDocument()), new ServerAddress());
    }

    // ---- assignDay

    @Test void assignIsOneUpsertWithSetOnInsertOnly() {
        Document stored = new Document("topic", "Git");
        when(days.findOneAndUpdate(any(Bson.class), any(Bson.class), any(FindOneAndUpdateOptions.class))).thenReturn(stored);
        assertSame(stored, repo.assignDay(user, day, "Git", "Q?"));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<FindOneAndUpdateOptions> o = ArgumentCaptor.forClass(FindOneAndUpdateOptions.class);
        verify(days, times(1)).findOneAndUpdate(f.capture(), u.capture(), o.capture());
        BsonDocument filter = bson(f.getValue());
        assertEquals(user, filter.getObjectId("userId").getValue());
        assertEquals(day, filter.getString("day").getValue());
        assertEquals(Set.of("userId", "day"), filter.keySet());
        BsonDocument update = bson(u.getValue());
        assertEquals(Set.of("$setOnInsert"), update.keySet());
        BsonDocument ins = update.getDocument("$setOnInsert");
        assertEquals(Set.of("userId", "day", "topic", "question", "status", "createdAt"), ins.keySet());
        assertEquals(user, ins.getObjectId("userId").getValue());
        assertEquals("assigned", ins.getString("status").getValue());
        assertTrue(ins.get("createdAt").isDateTime());
        assertFalse(ins.containsKey("_class"));
        assertTrue(o.getValue().isUpsert());
        assertEquals(ReturnDocument.AFTER, o.getValue().getReturnDocument());
    }

    @Test void duplicateKeyAsCommandExceptionFallsBackToFindOne() {
        when(days.findOneAndUpdate(any(Bson.class), any(Bson.class), any(FindOneAndUpdateOptions.class))).thenThrow(dupCommand());
        Document winner = new Document("topic", "Winner");
        FindIterable<Document> it = mock(FindIterable.class);
        when(days.find(any(Bson.class))).thenReturn(it);
        when(it.first()).thenReturn(winner);
        assertSame(winner, repo.assignDay(user, day, "Mine", "Q"));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(days).find(f.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
    }

    @Test void duplicateKeyAsWriteExceptionFallsBackToFindOne() {
        when(days.findOneAndUpdate(any(Bson.class), any(Bson.class), any(FindOneAndUpdateOptions.class))).thenThrow(dupWrite());
        assertEquals(ErrorCategory.DUPLICATE_KEY, dupWrite().getError().getCategory());
        Document winner = new Document("topic", "Winner");
        FindIterable<Document> it = mock(FindIterable.class);
        when(days.find(any(Bson.class))).thenReturn(it);
        when(it.first()).thenReturn(winner);
        assertSame(winner, repo.assignDay(user, day, "Mine", "Q"));
    }

    @Test void nonDuplicateErrorsPropagate() {
        MongoCommandException other = new MongoCommandException(
                new BsonDocument("code", new BsonInt32(13)).append("errmsg", new BsonString("x")), new ServerAddress());
        when(days.findOneAndUpdate(any(Bson.class), any(Bson.class), any(FindOneAndUpdateOptions.class))).thenThrow(other);
        assertThrows(MongoCommandException.class, () -> repo.assignDay(user, day, "t", "q"));
        verify(days, never()).find(any(Bson.class));
    }

    @Test void stillMissingAfterDuplicateIs500() {
        when(days.findOneAndUpdate(any(Bson.class), any(Bson.class), any(FindOneAndUpdateOptions.class))).thenThrow(dupCommand());
        FindIterable<Document> it = mock(FindIterable.class);
        when(days.find(any(Bson.class))).thenReturn(it);
        when(it.first()).thenReturn(null);
        ApiException e = assertThrows(ApiException.class, () -> repo.assignDay(user, day, "t", "q"));
        assertEquals(500, e.getStatus());
        assertEquals("Failed to assign daily practice", e.getMessage());
    }

    // ---- findDay / completeDay

    @Test void findDayFiltersByUserAndDay() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(days.find(any(Bson.class))).thenReturn(it);
        assertTrue(repo.findDay(user, day).isEmpty());
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(days).find(f.capture());
        BsonDocument b = bson(f.getValue());
        assertEquals(user, b.getObjectId("userId").getValue());
        assertEquals(day, b.getString("day").getValue());
    }

    @Test void completeFiltersOnAssignedAndSetsOnlyTheCompletionFields() {
        Document done = new Document("status", "completed");
        when(days.findOneAndUpdate(any(Bson.class), any(Bson.class), any(FindOneAndUpdateOptions.class))).thenReturn(done);
        assertEquals(Optional.of(done), repo.completeDay(user, day, "answer", 8, "fb"));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<FindOneAndUpdateOptions> o = ArgumentCaptor.forClass(FindOneAndUpdateOptions.class);
        verify(days).findOneAndUpdate(f.capture(), u.capture(), o.capture());
        BsonDocument filter = bson(f.getValue());
        assertEquals(user, filter.getObjectId("userId").getValue());
        assertEquals("assigned", filter.getString("status").getValue());
        assertEquals(day, filter.getString("day").getValue());
        BsonDocument set = bson(u.getValue()).getDocument("$set");
        assertEquals(Set.of("status", "answer", "score", "feedback", "completedAt"), set.keySet());
        assertEquals("completed", set.getString("status").getValue());
        assertTrue(set.get("score").isInt32());
        assertEquals(8, set.getInt32("score").getValue());
        assertTrue(set.get("completedAt").isDateTime());
        assertFalse(o.getValue().isUpsert());
        assertEquals(ReturnDocument.AFTER, o.getValue().getReturnDocument());
    }

    @Test void completeLoserGetsEmpty() {
        when(days.findOneAndUpdate(any(Bson.class), any(Bson.class), any(FindOneAndUpdateOptions.class))).thenReturn(null);
        assertTrue(repo.completeDay(user, day, "a", 1, "f").isEmpty());
    }

    // ---- streaks

    @Test void findStreakUsesUserIdAsIdAndReadsNumbers() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(streaks.find(any(Bson.class))).thenReturn(it);
        when(it.first()).thenReturn(new Document("_id", user).append("current", 2.0).append("best", 4).append("lastDay", day));
        assertEquals(Optional.of(new StreakState(2, 4, day)), repo.findStreak(user));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(streaks).find(f.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("_id").getValue());
    }

    @Test void upsertStreakShape() {
        repo.upsertStreak(user, new StreakState(3, 5, day));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<UpdateOptions> o = ArgumentCaptor.forClass(UpdateOptions.class);
        verify(streaks).updateOne(f.capture(), u.capture(), o.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("_id").getValue());
        BsonDocument update = bson(u.getValue());
        assertEquals(Set.of("$set"), update.keySet());
        BsonDocument set = update.getDocument("$set");
        assertEquals(Set.of("current", "best", "lastDay", "updatedAt"), set.keySet());
        assertTrue(set.get("current").isInt32());
        assertTrue(set.get("best").isInt32());
        assertEquals(day, set.getString("lastDay").getValue());
        assertTrue(set.get("updatedAt").isDateTime());
        assertTrue(o.getValue().isUpsert());
    }

    // ---- read-only cross-slice reads

    private FindIterable<Document> iterable(MongoCollection<Document> c, List<Document> docs) {
        FindIterable<Document> it = mock(FindIterable.class);
        when(c.find(any(Bson.class))).thenReturn(it);
        when(it.projection(any())).thenReturn(it);
        when(it.sort(any())).thenReturn(it);
        when(it.limit(anyInt())).thenReturn(it);
        when(it.iterator()).thenAnswer(i -> {
            var cur = mock(com.mongodb.client.MongoCursor.class);
            var iter = docs.iterator();
            when(cur.hasNext()).thenAnswer(x -> iter.hasNext());
            when(cur.next()).thenAnswer(x -> iter.next());
            return cur;
        });
        return it;
    }

    private static int anyInt() { return org.mockito.ArgumentMatchers.anyInt(); }

    @Test void cvTitlesFilterUserAndSourceKeepOnlyRealCvKeys() {
        FindIterable<Document> it = iterable(topics, List.of(
                new Document("title", "A").append("cvKey", "k1"),
                new Document("title", "B").append("cvKey", ""),
                new Document("title", "C"),
                new Document("cvKey", "k2")));
        assertEquals(List.of("A", ""), repo.cvTopicTitles(user));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(topics).find(f.capture());
        BsonDocument b = bson(f.getValue());
        assertEquals(user, b.getObjectId("userId").getValue());
        assertEquals("cv", b.getString("source").getValue());
        ArgumentCaptor<Bson> s = ArgumentCaptor.forClass(Bson.class);
        verify(it).sort(s.capture());
        assertEquals(1, bson(s.getValue()).getInt32("_id").getValue());
    }

    @Test void topicTitlesAreUserScopedAndMissingTitleIsEmpty() {
        iterable(topics, List.of(new Document("title", "T"), new Document("x", 1)));
        assertEquals(List.of("T", ""), repo.topicTitles(user));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(topics).find(f.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
    }

    @Test void latestRoleIsUserScopedNewestFirstAndNullWhenEmpty() {
        FindIterable<Document> it = iterable(sessions, List.of());
        when(it.first()).thenReturn(new Document("role", "SRE"), new Document("role", ""), (Document) null);
        assertEquals("SRE", repo.latestRole(user));
        assertNull(repo.latestRole(user));
        assertNull(repo.latestRole(user));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(sessions, times(3)).find(f.capture());
        assertEquals(user, bson(f.getAllValues().get(0)).getObjectId("userId").getValue());
        ArgumentCaptor<Bson> s = ArgumentCaptor.forClass(Bson.class);
        verify(it, times(3)).sort(s.capture());
        assertEquals(-1, bson(s.getValue()).getInt32("createdAt").getValue());
        verify(it, times(3)).limit(1);
    }

    @Test void noWritesToForeignCollections() {
        iterable(topics, List.of());
        iterable(sessions, List.of());
        repo.cvTopicTitles(user);
        repo.topicTitles(user);
        repo.latestRole(user);
        verify(topics, never()).insertOne(any());
        verify(topics, never()).updateOne(any(Bson.class), any(Bson.class));
        verifyNoMoreInteractions(streaks);
    }

    @Test void dateTypeHelperSanity() {
        assertInstanceOf(Date.class, new Date());
    }
}
