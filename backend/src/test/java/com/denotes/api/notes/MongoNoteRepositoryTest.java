package com.denotes.api.notes;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.mongodb.MongoClientSettings;
import com.mongodb.client.FindIterable;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.result.DeleteResult;
import com.mongodb.client.result.UpdateResult;
import org.bson.BsonDocument;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

@SuppressWarnings({"unchecked", "rawtypes"})
class MongoNoteRepositoryTest {
    MongoCollection<Document> coll = mock(MongoCollection.class);
    MongoNoteRepository repo;
    final ObjectId user = new ObjectId("507f1f77bcf86cd799439011");
    final ObjectId note = new ObjectId("507f1f77bcf86cd799439099");

    @BeforeEach void setUp() {
        MongoDatabase db = mock(MongoDatabase.class);
        when(db.getCollection("notes")).thenReturn(coll);
        repo = new MongoNoteRepository(db);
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

    @Test void insertBuildsExactDocument() {
        ArgumentCaptor<Document> cap = ArgumentCaptor.forClass(Document.class);
        repo.insert(user, "T", "c", "s", "tr", null);
        verify(coll).insertOne(cap.capture());
        Document d = cap.getValue();
        assertEquals(java.util.Set.of("title", "content", "summary", "transcription", "userId", "createdAt", "updatedAt"),
                d.keySet());
        assertInstanceOf(ObjectId.class, d.get("userId"));
        assertEquals(user, d.get("userId"));
        assertInstanceOf(java.util.Date.class, d.get("createdAt"));
        assertInstanceOf(java.util.Date.class, d.get("updatedAt"));
        assertFalse(d.containsKey("topicId"));
        assertFalse(d.containsKey("_class"));
    }

    @Test void insertIncludesTopicIdWhenGiven() {
        ArgumentCaptor<Document> cap = ArgumentCaptor.forClass(Document.class);
        repo.insert(user, "T", "", "", "", "tp");
        verify(coll).insertOne(cap.capture());
        assertEquals("tp", cap.getValue().get("topicId"));
    }

    @Test void findAllFiltersByUserAndSortsNewestFirst() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(coll.find(any(Bson.class))).thenReturn(it);
        when(it.sort(any())).thenReturn(it);
        when(it.into(any())).thenReturn(new java.util.ArrayList<>());
        repo.findAll(user);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
        ArgumentCaptor<Bson> s = ArgumentCaptor.forClass(Bson.class);
        verify(it).sort(s.capture());
        assertEquals(-1, bson(s.getValue()).getInt32("createdAt").getValue());
    }

    @Test void findByIdFiltersIdAndUser() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(coll.find(any(Bson.class))).thenReturn(it);
        repo.findById(user, note);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        BsonDocument b = bson(f.getValue());
        assertEquals(user, b.getObjectId("userId").getValue());
        assertEquals(note, b.getObjectId("_id").getValue());
    }

    @Test void updateScopesByUserAndSetsOnlyAllowedFields() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(1, 1L, null));
        assertTrue(repo.update(user, note, "t", "c", "s", null));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateOne(f.capture(), u.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
        BsonDocument set = bson(u.getValue()).getDocument("$set");
        assertEquals(java.util.Set.of("title", "content", "summary", "topicId", "updatedAt"), set.keySet());
        assertTrue(set.get("topicId").isNull());
        assertEquals(1, bson(u.getValue()).size());
    }

    @Test void updateReturnsFalseWhenNothingMatched() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(0, 0L, null));
        assertFalse(repo.update(user, note, "t", "", "", "x"));
    }

    @Test void deleteScopesByUser() {
        when(coll.deleteOne(any(Bson.class))).thenReturn(DeleteResult.acknowledged(1));
        assertTrue(repo.delete(user, note));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).deleteOne(f.capture());
        BsonDocument b = bson(f.getValue());
        assertEquals(user, b.getObjectId("userId").getValue());
        assertEquals(note, b.getObjectId("_id").getValue());
    }
}
