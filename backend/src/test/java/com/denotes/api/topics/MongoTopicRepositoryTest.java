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
import org.bson.BsonObjectId;
import org.bson.BsonString;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

@SuppressWarnings({"unchecked", "rawtypes"})
class MongoTopicRepositoryTest {
    MongoCollection<Document> coll = mock(MongoCollection.class);
    MongoCollection<Document> notes = mock(MongoCollection.class);
    MongoCollection<Document> shared = mock(MongoCollection.class);
    MongoTopicRepository repo;
    final ObjectId user = new ObjectId("507f1f77bcf86cd799439011");
    final ObjectId topic = new ObjectId("507f1f77bcf86cd799439099");
    final ObjectId other = new ObjectId("507f1f77bcf86cd799439088");

    @BeforeEach void setUp() {
        MongoDatabase db = mock(MongoDatabase.class);
        when(db.getCollection("topics")).thenReturn(coll);
        when(db.getCollection("notes")).thenReturn(notes);
        when(db.getCollection("sharedTopics")).thenReturn(shared);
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

    /** The $in members of a field, asserting both stored forms of each id are present. */
    private static void assertBothForms(BsonDocument filter, String field, ObjectId... ids) {
        var values = filter.getDocument(field).getArray("$in");
        assertEquals(ids.length * 2, values.size());
        for (ObjectId id : ids) {
            assertTrue(values.contains(new BsonString(id.toHexString())), field + " string form");
            assertTrue(values.contains(new BsonObjectId(id)), field + " ObjectId form");
        }
    }

    private static void assertObjectIds(BsonDocument filter, String field, ObjectId... ids) {
        var values = filter.getDocument(field).getArray("$in");
        assertEquals(java.util.Arrays.stream(ids).map(BsonObjectId::new).toList(), values.getValues());
    }

    @Test void findChildrenMatchesStringAndObjectIdParentsForTheUser() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(coll.find(any(Bson.class))).thenReturn(it);
        when(it.projection(any())).thenReturn(it);
        when(it.into(any())).thenReturn(new java.util.ArrayList<>());
        repo.findChildren(user, List.of(topic, other));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        BsonDocument filter = bson(f.getValue());
        assertEquals(user, filter.getObjectId("userId").getValue());
        assertBothForms(filter, "parentTopicId", topic, other);
    }

    @Test void pullLinkedTopicsScopesByUser() {
        repo.pullLinkedTopics(user, List.of(topic, other));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateMany(f.capture(), u.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
        assertObjectIds(bson(f.getValue()), "linkedTopics", topic, other);
        assertEquals(2, bson(u.getValue()).getDocument("$pullAll").getArray("linkedTopics").size());
    }

    @Test void deleteNotesMatchesBothFormsForTheUser() {
        repo.deleteNotes(user, List.of(topic, other));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(notes).deleteMany(f.capture());
        BsonDocument filter = bson(f.getValue());
        assertEquals(user, filter.getObjectId("userId").getValue());
        assertBothForms(filter, "topicId", topic, other);
        verifyNoInteractions(coll);
    }

    @Test void pullSharedTopicsScopesBySharer() {
        repo.pullSharedTopics(user, List.of(topic));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(shared).updateMany(f.capture(), u.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("sharedBy").getValue());
        assertObjectIds(bson(f.getValue()), "topicIds", topic);
        assertEquals(1, bson(u.getValue()).getDocument("$pullAll").getArray("topicIds").size());
    }

    @Test void deleteManyScopesByUser() {
        when(coll.deleteMany(any(Bson.class))).thenReturn(DeleteResult.acknowledged(2));
        assertEquals(2, repo.deleteMany(user, List.of(topic, other)));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).deleteMany(f.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
        assertObjectIds(bson(f.getValue()), "_id", topic, other);
    }

    @Test void deleteScopesByUser() {
        when(coll.deleteOne(any(Bson.class))).thenReturn(DeleteResult.acknowledged(1));
        assertTrue(repo.delete(user, topic));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).deleteOne(f.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
    }
}
