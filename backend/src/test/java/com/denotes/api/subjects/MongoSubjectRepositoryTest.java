package com.denotes.api.subjects;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.denotes.api.error.ApiException;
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
import org.mockito.InOrder;

@SuppressWarnings({"unchecked", "rawtypes"})
class MongoSubjectRepositoryTest {
    MongoCollection<Document> coll = mock(MongoCollection.class);
    MongoCollection<Document> topics = mock(MongoCollection.class);
    MongoSubjectRepository repo;
    final ObjectId user = new ObjectId("507f1f77bcf86cd799439011");
    final ObjectId subj = new ObjectId("507f1f77bcf86cd799439099");

    @BeforeEach void setUp() {
        MongoDatabase db = mock(MongoDatabase.class);
        when(db.getCollection("subjects")).thenReturn(coll);
        when(db.getCollection("topics")).thenReturn(topics);
        repo = new MongoSubjectRepository(db);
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
        repo.insert(user, "T", "d", "#fff");
        verify(coll).insertOne(cap.capture());
        Document d = cap.getValue();
        assertEquals(java.util.Set.of("title", "description", "color", "userId", "createdAt", "updatedAt"), d.keySet());
        assertEquals(user, d.get("userId"));
        assertInstanceOf(java.util.Date.class, d.get("createdAt"));
        assertEquals("d", d.get("description"));
        assertFalse(d.containsKey("_class"));
        assertFalse(d.containsKey("source"));
    }

    @Test void listFiltersByUserAndSortsByTitleAscendingWithNoCollation() {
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
        BsonDocument sort = bson(s.getValue());
        assertEquals(1, sort.size());
        assertEquals(1, sort.getInt32("title").getValue());
        verify(it, never()).collation(any());
    }

    @Test void updateSetsExactlyFourFieldsFilteredByIdAndUser() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(1, 1L, null));
        assertTrue(repo.update(user, subj, "t", "d", "c"));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateOne(f.capture(), u.capture());
        BsonDocument filter = bson(f.getValue());
        assertEquals(java.util.Set.of("_id", "userId"), filter.keySet());
        assertEquals(user, filter.getObjectId("userId").getValue());
        assertEquals(subj, filter.getObjectId("_id").getValue());
        assertEquals(java.util.Set.of("title", "description", "color", "updatedAt"), bson(u.getValue()).getDocument("$set").keySet());
        assertEquals(1, bson(u.getValue()).size());
    }

    @Test void updateReturnsFalseWhenNothingMatched() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(0, 0L, null));
        assertFalse(repo.update(user, subj, "t", "d", "c"));
    }

    @Test void deleteUnsetsRawStringOnUsersTopicsStrictlyBeforeDeleting() {
        when(coll.deleteOne(any(Bson.class))).thenReturn(DeleteResult.acknowledged(1));
        assertTrue(repo.deleteSubject(user, subj.toHexString()));
        InOrder order = inOrder(topics, coll);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        order.verify(topics).updateMany(f.capture(), u.capture());
        order.verify(coll).deleteOne(any(Bson.class));
        BsonDocument filter = bson(f.getValue());
        assertEquals(user, filter.getObjectId("userId").getValue());
        assertEquals(subj.toHexString(), filter.getString("subjectId").getValue());
        assertEquals(java.util.Set.of("subjectId"), bson(u.getValue()).getDocument("$unset").keySet());
        verify(topics, never()).deleteOne(any(Bson.class));
        verify(topics, never()).deleteMany(any(Bson.class));
    }

    @Test void missingSubjectStillUnsetsTopicsAndReturnsFalse() {
        when(coll.deleteOne(any(Bson.class))).thenReturn(DeleteResult.acknowledged(0));
        assertFalse(repo.deleteSubject(user, subj.toHexString()));
        verify(topics).updateMany(any(Bson.class), any(Bson.class));
    }

    @Test void invalidIdUnsetsThenThrows400WithoutDeleting() {
        ApiException e = assertThrows(ApiException.class, () -> repo.deleteSubject(user, "not-an-id"));
        assertEquals(400, e.getStatus());
        verify(topics).updateMany(any(Bson.class), any(Bson.class));
        verify(coll, never()).deleteOne(any(Bson.class));
    }

    @Test void deleteFilterIsIdAndUser() {
        when(coll.deleteOne(any(Bson.class))).thenReturn(DeleteResult.acknowledged(1));
        repo.deleteSubject(user, subj.toHexString());
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).deleteOne(f.capture());
        BsonDocument b = bson(f.getValue());
        assertEquals(user, b.getObjectId("userId").getValue());
        assertEquals(subj, b.getObjectId("_id").getValue());
    }
}
