package com.denotes.api.friends;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.mongodb.client.FindIterable;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

@SuppressWarnings({"unchecked", "rawtypes"})
class MongoFriendshipLookupTest {
    MongoCollection<Document> coll = mock(MongoCollection.class);
    FindIterable<Document> it = mock(FindIterable.class);
    MongoFriendshipLookup lookup;
    final ObjectId caller = new ObjectId("507f1f77bcf86cd799439011");
    final ObjectId other = new ObjectId("507f1f77bcf86cd799439022");

    @BeforeEach void setUp() {
        MongoDatabase db = mock(MongoDatabase.class);
        when(db.getCollection("friendRequests")).thenReturn(coll);
        when(coll.find(any(Bson.class))).thenReturn(it);
        when(it.limit(1)).thenReturn(it);
        lookup = new MongoFriendshipLookup(db);
    }

    @Test void filterIsTheExactBidirectionalAcceptedOr() {
        when(it.first()).thenReturn(new Document("secret", "never returned"));
        assertTrue(lookup.areAcceptedFriends(caller, other));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        Document filter = (Document) f.getValue();
        java.util.List<Document> or = (java.util.List<Document>) filter.get("$or");
        assertEquals(1, filter.size());
        assertEquals(new Document("from", caller).append("to", other).append("status", "accepted"), or.get(0));
        assertEquals(new Document("to", caller).append("from", other).append("status", "accepted"), or.get(1));
        assertEquals(2, or.size());
        verify(it).limit(1);
    }

    @Test void noDocumentMeansNotFriends() {
        when(it.first()).thenReturn(null);
        assertFalse(lookup.areAcceptedFriends(caller, other));
    }

    @Test void everyBranchContainsTheCallerId() {
        when(it.first()).thenReturn(null);
        lookup.areAcceptedFriends(caller, other);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        for (Document d : (java.util.List<Document>) ((Document) f.getValue()).get("$or")) {
            assertTrue(caller.equals(d.get("from")) || caller.equals(d.get("to")));
            assertEquals("accepted", d.get("status"));
        }
    }
}
