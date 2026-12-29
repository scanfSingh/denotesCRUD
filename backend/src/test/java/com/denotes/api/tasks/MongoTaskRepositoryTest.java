package com.denotes.api.tasks;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.mongodb.MongoClientSettings;
import com.mongodb.client.FindIterable;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import com.mongodb.client.result.DeleteResult;
import com.mongodb.client.result.UpdateResult;
import java.util.Date;
import org.bson.BsonDocument;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

@SuppressWarnings({"unchecked", "rawtypes"})
class MongoTaskRepositoryTest {
    MongoCollection<Document> coll = mock(MongoCollection.class);
    MongoTaskRepository repo;
    final ObjectId user = new ObjectId("507f1f77bcf86cd799439011");
    final ObjectId friend = new ObjectId("507f1f77bcf86cd799439022");
    final ObjectId task = new ObjectId("507f1f77bcf86cd799439099");

    @BeforeEach void setUp() {
        MongoDatabase db = mock(MongoDatabase.class);
        when(db.getCollection("tasks")).thenReturn(coll);
        repo = new MongoTaskRepository(db);
    }

    private static BsonDocument bson(Bson b) {
        return b.toBsonDocument(BsonDocument.class, MongoClientSettings.getDefaultCodecRegistry());
    }

    /** The {$or} branches' field names, whether the filter is {$and:[{_id},{$or}]} or flat. */
    private static java.util.List<String> orFields(Bson filter) {
        BsonDocument d = bson(filter);
        BsonDocument or = null;
        for (var e : d.getArray("$and")) if (e.asDocument().containsKey("$or")) or = e.asDocument();
        assertNotNull(or);
        java.util.List<String> names = new java.util.ArrayList<>();
        for (var branch : or.getArray("$or")) {
            String k = branch.asDocument().keySet().iterator().next();
            names.add(k);
        }
        return names;
    }

    private static BsonDocument idPart(Bson filter) {
        for (var e : bson(filter).getArray("$and")) if (e.asDocument().containsKey("_id")) return e.asDocument();
        throw new AssertionError("no _id in filter");
    }

    @Test void insertWithoutAssigneeOrDeadlineHasNoOptionalFields() {
        ArgumentCaptor<Document> cap = ArgumentCaptor.forClass(Document.class);
        repo.insert(user, "T", "", "Me", null, null, null);
        verify(coll).insertOne(cap.capture());
        Document d = cap.getValue();
        assertEquals(java.util.Set.of("title", "description", "completed", "userId", "createdBy", "createdByName",
                "createdAt", "updatedAt"), d.keySet());
        assertEquals(false, d.get("completed"));
        assertEquals(user, d.get("userId"));
        assertEquals(user, d.get("createdBy"));
        assertInstanceOf(Date.class, d.get("createdAt"));
        assertFalse(d.containsKey("_class"));
    }

    @Test void insertWithAssigneeAndDeadlineStoresTypedValues() {
        ArgumentCaptor<Document> cap = ArgumentCaptor.forClass(Document.class);
        Date dl = new Date(0);
        repo.insert(user, "T", "d", "Me", friend, "Pal", dl);
        verify(coll).insertOne(cap.capture());
        Document d = cap.getValue();
        assertEquals(friend, d.get("assignedTo"));
        assertEquals("Pal", d.get("assignedToName"));
        assertEquals(dl, d.get("deadline"));
    }

    @Test void listFiltersOrOfThreeFieldsAndSortsCreatedAtDescendingOnly() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(coll.find(any(Bson.class))).thenReturn(it);
        when(it.sort(any())).thenReturn(it);
        when(it.into(any())).thenReturn(new java.util.ArrayList<>());
        repo.findAll(user);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        BsonDocument or = bson(f.getValue());
        assertEquals(java.util.Set.of("$or"), or.keySet());
        var branches = or.getArray("$or");
        assertEquals(3, branches.size());
        assertEquals(java.util.List.of("userId", "createdBy", "assignedTo"),
                branches.stream().map(b -> b.asDocument().keySet().iterator().next()).toList());
        for (var b : branches) assertEquals(user, b.asDocument().values().iterator().next().asObjectId().getValue());
        ArgumentCaptor<Bson> s = ArgumentCaptor.forClass(Bson.class);
        verify(it).sort(s.capture());
        BsonDocument sort = bson(s.getValue());
        assertEquals(1, sort.size());
        assertEquals(-1, sort.getInt32("createdAt").getValue());
    }

    @Test void findAccessibleScopesByIdAndParticipantOr() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(coll.find(any(Bson.class))).thenReturn(it);
        repo.findAccessible(user, task, true);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        assertEquals(task, idPart(f.getValue()).getObjectId("_id").getValue());
        assertEquals(java.util.List.of("userId", "createdBy", "assignedTo"), orFields(f.getValue()));
    }

    @Test void findAccessibleForDeleteExcludesAssignee() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(coll.find(any(Bson.class))).thenReturn(it);
        repo.findAccessible(user, task, false);
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        assertEquals(java.util.List.of("userId", "createdBy"), orFields(f.getValue()));
    }

    @Test void existenceProbeIsIdOnlyWithIdProjection() {
        FindIterable<Document> it = mock(FindIterable.class);
        when(coll.find(any(Bson.class))).thenReturn(it);
        when(it.projection(any())).thenReturn(it);
        when(it.first()).thenReturn(new Document("_id", task));
        assertTrue(repo.exists(task));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).find(f.capture());
        assertEquals(java.util.Set.of("_id"), bson(f.getValue()).keySet());
        ArgumentCaptor<Bson> p = ArgumentCaptor.forClass(Bson.class);
        verify(it).projection(p.capture());
        assertEquals(java.util.Set.of("_id"), bson(p.getValue()).keySet());
        when(it.first()).thenReturn(null);
        assertFalse(repo.exists(task));
    }

    @Test void updateWithoutAssigneeAndDeadlineMergesOneUnset() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(1, 1L, null));
        assertTrue(repo.update(user, task, "t", "d", false, null, null, null));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateOne(f.capture(), u.capture());
        BsonDocument upd = bson(u.getValue());
        assertEquals(java.util.Set.of("$set", "$unset"), upd.keySet());
        assertEquals(java.util.Set.of("title", "description", "completed", "updatedAt"), upd.getDocument("$set").keySet());
        assertEquals(java.util.Set.of("assignedTo", "assignedToName", "deadline"), upd.getDocument("$unset").keySet());
        assertFalse(upd.getDocument("$set").getBoolean("completed").getValue());
        assertEquals(java.util.List.of("userId", "createdBy", "assignedTo"), orFields(f.getValue()));
        assertEquals(task, idPart(f.getValue()).getObjectId("_id").getValue());
    }

    @Test void updateWithAssigneeAndDeadlineSetsThemAndHasNoUnset() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(1, 1L, null));
        repo.update(user, task, "t", "d", true, friend, "Pal", new Date(5));
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateOne(any(Bson.class), u.capture());
        BsonDocument upd = bson(u.getValue());
        assertEquals(java.util.Set.of("$set"), upd.keySet());
        assertEquals(java.util.Set.of("title", "description", "completed", "updatedAt", "assignedTo", "assignedToName",
                "deadline"), upd.getDocument("$set").keySet());
    }

    @Test void updateOnlyDeadlineMissingUnsetsOnlyDeadlineAndOnlyAssigneeMissingUnsetsBoth() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(1, 1L, null));
        repo.update(user, task, "t", "d", true, friend, "Pal", null);
        repo.update(user, task, "t", "d", true, null, null, new Date(5));
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll, times(2)).updateOne(any(Bson.class), u.capture());
        assertEquals(java.util.Set.of("deadline"), bson(u.getAllValues().get(0)).getDocument("$unset").keySet());
        assertEquals(java.util.Set.of("assignedTo", "assignedToName"), bson(u.getAllValues().get(1)).getDocument("$unset").keySet());
    }

    @Test void updateReturnsFalseWhenNothingMatched() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(0, 0L, null));
        assertFalse(repo.update(user, task, "t", "d", false, null, null, null));
    }

    @Test void assigneeUpdateFiltersOnAssignmentAndNeverTouchesIt() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(1, 1L, null));
        assertTrue(repo.updateAsAssignee(user, task, "t", "d", true, new Date(5)));
        assertTrue(repo.updateAsAssignee(user, task, "t", "d", false, null));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll, times(2)).updateOne(f.capture(), u.capture());
        assertEquals(task, idPart(f.getValue()).getObjectId("_id").getValue());
        assertTrue(bson(f.getValue()).toJson().contains("\"assignedTo\": {\"$oid\": \"" + user.toHexString()));
        assertFalse(bson(f.getValue()).toJson().contains("$or"));
        BsonDocument with = bson(u.getAllValues().get(0));
        assertEquals(java.util.Set.of("$set"), with.keySet());
        assertEquals(java.util.Set.of("title", "description", "completed", "updatedAt", "deadline"),
                with.getDocument("$set").keySet());
        BsonDocument without = bson(u.getAllValues().get(1));
        assertEquals(java.util.Set.of("title", "description", "completed", "updatedAt"), without.getDocument("$set").keySet());
        assertEquals(java.util.Set.of("deadline"), without.getDocument("$unset").keySet());
    }

    @Test void updateKeepsStoredNameWhenNameIsNull() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(1, 1L, null));
        repo.update(user, task, "t", "d", false, friend, null, new Date(5));
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateOne(any(Bson.class), u.capture());
        BsonDocument upd = bson(u.getValue());
        assertEquals(java.util.Set.of("$set"), upd.keySet());
        assertTrue(upd.getDocument("$set").containsKey("assignedTo"));
        assertFalse(upd.getDocument("$set").containsKey("assignedToName"));
    }

    @Test void toggleSetsOnlyCompletedAndUpdatedAt() {
        when(coll.updateOne(any(Bson.class), any(Bson.class))).thenReturn(UpdateResult.acknowledged(1, 1L, null));
        assertTrue(repo.setCompleted(user, task, true));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        ArgumentCaptor<Bson> u = ArgumentCaptor.forClass(Bson.class);
        verify(coll).updateOne(f.capture(), u.capture());
        BsonDocument upd = bson(u.getValue());
        assertEquals(java.util.Set.of("$set"), upd.keySet());
        assertEquals(java.util.Set.of("completed", "updatedAt"), upd.getDocument("$set").keySet());
        assertTrue(upd.getDocument("$set").getBoolean("completed").getValue());
        assertEquals(java.util.List.of("userId", "createdBy", "assignedTo"), orFields(f.getValue()));
    }

    @Test void deleteFilterIsIdPlusOwnerOrWithoutAssignee() {
        when(coll.deleteOne(any(Bson.class))).thenReturn(DeleteResult.acknowledged(1));
        assertTrue(repo.delete(user, task));
        ArgumentCaptor<Bson> f = ArgumentCaptor.forClass(Bson.class);
        verify(coll).deleteOne(f.capture());
        assertEquals(java.util.List.of("userId", "createdBy"), orFields(f.getValue()));
        assertEquals(task, idPart(f.getValue()).getObjectId("_id").getValue());
        when(coll.deleteOne(any(Bson.class))).thenReturn(DeleteResult.acknowledged(0));
        assertFalse(repo.delete(user, task));
    }
}
