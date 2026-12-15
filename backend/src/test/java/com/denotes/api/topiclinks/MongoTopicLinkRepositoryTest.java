package com.denotes.api.topiclinks;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.mongodb.MongoClientSettings;
import com.mongodb.client.FindIterable;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import org.bson.BsonDocument;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

@SuppressWarnings({"unchecked", "rawtypes"})
class MongoTopicLinkRepositoryTest {
    MongoCollection<Document> coll = mock(MongoCollection.class);
    MongoTopicLinkRepository repo;
    final ObjectId user = new ObjectId("507f1f77bcf86cd799439011");
    final ObjectId a = new ObjectId("507f1f77bcf86cd7994390aa");
    final ObjectId b = new ObjectId("507f1f77bcf86cd7994390bb");

    @BeforeEach void setUp() {
        MongoDatabase db = mock(MongoDatabase.class);
        when(db.getCollection("topics")).thenReturn(coll);
        repo = new MongoTopicLinkRepository(db);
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

    @Test void ownsFiltersByIdAndUser() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(coll.find(any(Bson.class))).thenReturn(it);
        when(it.first()).thenReturn(new Document());
        assertTrue(repo.owns(user, a));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
        assertEquals(a, bson(f.getValue()).getObjectId("_id").getValue());
        when(it.first()).thenReturn(null);
        assertFalse(repo.owns(user, b));
    }

    @Test void addLinkUsesAddToSetScopedByIdAndUser() {
        repo.addLink(user, a, b);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateOne(f.capture(), u.capture());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
        assertEquals(a, bson(f.getValue()).getObjectId("_id").getValue());
        BsonDocument upd = bson(u.getValue());
        assertEquals(java.util.Set.of("$addToSet"), upd.keySet());
        assertEquals(b, upd.getDocument("$addToSet").getObjectId("linkedTopics").getValue());
    }

    @Test void removeLinkUsesPullScopedByIdAndUserSoForeignTopicsAreUntouched() {
        repo.removeLink(user, a, b);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateOne(f.capture(), u.capture());
        assertEquals(java.util.Set.of("_id", "userId"), bson(f.getValue()).keySet());
        assertEquals(user, bson(f.getValue()).getObjectId("userId").getValue());
        assertEquals(b, bson(u.getValue()).getDocument("$pull").getObjectId("linkedTopics").getValue());
        verify(coll, never()).deleteOne(any(Bson.class));
    }
}
