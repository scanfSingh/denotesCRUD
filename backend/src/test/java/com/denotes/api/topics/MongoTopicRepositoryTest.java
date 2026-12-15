package com.denotes.api.topics;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.mongodb.MongoClientSettings;
import com.mongodb.client.FindIterable;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.result.DeleteResult;
import com.mongodb.client.result.UpdateResult;
import java.util.List;
import java.util.Map;
import org.bson.BsonDocument;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

@SuppressWarnings({"unchecked", "rawtypes"})
class MongoTopicRepositoryTest {
    MongoCollection<Document> coll = mock(MongoCollection.class);
    MongoTopicRepository repo;
    final ObjectId user = new ObjectId("507f1f77bcf86cd799439011");
    final ObjectId topic = new ObjectId("507f1f77bcf86cd799439099");

    @BeforeEach void setUp() {
        MongoDatabase db = mock(MongoDatabase.class);
        when(db.getCollection("topics")).thenReturn(coll);
        repo = new MongoTopicRepository(db);
    }

    /** Renders a filter and flattens a top-level $and so fields can be read directly. */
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
        repo.insert(user, "T", "<p>d</p>", "p1", null);
        verify(coll).insertOne(cap.capture());
        Document d = cap.getValue();
        assertEquals(user, d.get("userId"));
        assertInstanceOf(ObjectId.class, d.get("userId"));
        assertEquals("p1", d.get("parentTopicId"));
        assertFalse(d.containsKey("subjectId"));
        assertEquals(List.of(), d.get("linkedTopics"));
        assertInstanceOf(java.util.Date.class, d.get("createdAt"));
        assertInstanceOf(java.util.Date.class, d.get("updatedAt"));
        assertFalse(d.containsKey("_class"));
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
        repo.findById(user, topic);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        String json = bson(f.getValue()).toJson();
        assertTrue(json.contains(topic.toHexString()) && json.contains(user.toHexString()));
        assertTrue(json.contains("$oid"));
    }

    @Test void updateScopesByUserAndSets() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(1, 1L, null));
        assertTrue(repo.update(user, topic, Map.of("title", "x")));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateOne(f.capture(), u.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
        assertEquals("x", bson(u.getValue()).getDocument("$set").getString("title").getValue());
    }

    @Test void updateReturnsFalseWhenNothingMatched() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(0, 0L, null));
        assertFalse(repo.update(user, topic, Map.of("title", "x")));
    }

    @Test void cascadeFiltersPinned() {
        repo.pullLinkedTopic(user, topic);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateMany(f.capture(), u.capture());
        BsonDocument pf = bson(f.getValue());
        assertEquals(user, pf.getObjectId("userId").getValue());
        assertEquals(topic, pf.getObjectId("linkedTopics").getValue());
        assertEquals(topic, bson(u.getValue()).getDocument("$pull").getObjectId("linkedTopics").getValue());

        reset(coll);
        repo.unsetParentReferences(user, topic);
        verify(coll).updateMany(f.capture(), u.capture());
        BsonDocument uf = bson(f.getAllValues().get(f.getAllValues().size() - 1));
        assertEquals(user, uf.getObjectId("userId").getValue());
        // Parity quirk pinned: matched as ObjectId although parentTopicId is stored as a string.
        assertTrue(uf.get("parentTopicId").isObjectId());
        assertTrue(bson(u.getValue()).getDocument("$unset").containsKey("parentTopicId"));
    }

    @Test void deleteScopesByUser() {
        when(coll.deleteOne(any(Bson.class))).thenReturn(DeleteResult.acknowledged(1));
        assertTrue(repo.delete(user, topic));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).deleteOne(f.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
    }
}
