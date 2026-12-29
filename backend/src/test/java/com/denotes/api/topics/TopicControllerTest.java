package com.denotes.api.topics;

import static com.denotes.api.TestTokens.USER_ID;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.denotes.api.ApiTestBase;
import com.denotes.api.TestTokens;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class TopicControllerTest extends ApiTestBase {
    static final String TID = "507f1f77bcf86cd799439099";
    @Autowired MockMvc mvc;
    @MockitoBean TopicRepository repo;

    @BeforeEach void reset() { clearInvocations(repo); }

    private MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder b) {
        return b.header("Authorization", "Bearer " + TestTokens.valid()).contentType(MediaType.APPLICATION_JSON);
    }

    @Test void createReturns201AndScopesToToken() throws Exception {
        ObjectId id = new ObjectId(TID);
        when(repo.insert(any(), any(), any(), any(), any())).thenReturn(id);
        mvc.perform(auth(post("/api/v1/topics")).content("{\"title\":\"  Hello \",\"description\":\" d \",\"parentTopicId\":\" \"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(TID));
        verify(repo).insert(new ObjectId(USER_ID), "Hello", "d", null, null);
    }

    @Test void createBlankTitle400() throws Exception {
        mvc.perform(auth(post("/api/v1/topics")).content("{\"title\":\"   \"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Title is required"));
        mvc.perform(auth(post("/api/v1/topics")).content("{}")).andExpect(status().isBadRequest());
        verifyNoInteractions(repo);
    }

    @Test void createTrimsTextAsJavaScriptDoes() throws Exception {
        when(repo.insert(any(), any(), any(), any(), any())).thenReturn(A);
        mvc.perform(auth(post("/api/v1/topics")).content(
                        "{\"title\":\"\\u00a0\\u3000Go\\ufeff\",\"description\":\"\\u202f<p>a</p>\\u00a0\\n\"}"))
                .andExpect(status().isCreated());
        verify(repo).insert(U, "Go", "<p>a</p>", null, null);
    }

    @Test void createNbspOnlyTitle400() throws Exception {
        mvc.perform(auth(post("/api/v1/topics")).content("{\"title\":\"\\u00a0\\u2007\\ufeff\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Title is required"));
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content("{\"title\":\"\\u00a0\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Title is required"));
        verifyNoInteractions(repo);
    }

    @Test void createKeepsTitlesThatJavaScriptDoesNotTrim() throws Exception {
        when(repo.insert(any(), any(), any(), any(), any())).thenReturn(A);
        for (char c : new char[] {0x1C, 0x01, 0x85, 0x200B}) {
            clearInvocations(repo);
            String escaped = String.format("\\u%04x", (int) c);
            mvc.perform(auth(post("/api/v1/topics")).content("{\"title\":\"" + escaped + "\"}"))
                    .andExpect(status().isCreated());
            verify(repo).insert(U, String.valueOf(c), "", null, null);
        }
    }

    @Test @SuppressWarnings("unchecked") void updateTrimsTitleAndDescription() throws Exception {
        when(repo.update(any(), any(), any())).thenReturn(true);
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content(
                        "{\"title\":\"\\u00a0Go\\u00a0\",\"description\":\"\\u3000d\\ufeff\"}"))
                .andExpect(status().isNoContent());
        ArgumentCaptor<Map<String, Object>> cap = ArgumentCaptor.forClass(Map.class);
        verify(repo).update(eq(U), eq(A), cap.capture());
        assertEquals("Go", cap.getValue().get("title"));
        assertEquals("d", cap.getValue().get("description"));
    }

    @Test void descriptionCapAppliesAfterTrimming() throws Exception {
        when(repo.insert(any(), any(), any(), any(), any())).thenReturn(A);
        String max = "a".repeat(TopicService.MAX_DESCRIPTION_BYTES);
        mvc.perform(auth(post("/api/v1/topics"))
                        .content("{\"title\":\"t\",\"description\":\"\\u00a0\\u3000" + max + "\\u00a0\"}"))
                .andExpect(status().isCreated());
        verify(repo).insert(U, "t", max, null, null);
        clearInvocations(repo);
        mvc.perform(auth(post("/api/v1/topics"))
                        .content("{\"title\":\"t\",\"description\":\"\\u00a0" + max + "a\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Description is too large"));
        verifyNoInteractions(repo);
    }

    @Test void createSubjectUsesJavaScriptTrim() throws Exception {
        when(repo.insert(any(), any(), any(), any(), any())).thenReturn(A);
        Map<String, String> cases = new java.util.LinkedHashMap<>();
        cases.put("\\u00a0", null);
        cases.put("", null);
        cases.put("\\u3000s1\\u00a0", "s1");
        cases.put("\\u001c", "\u001c");
        for (Map.Entry<String, String> c : cases.entrySet()) {
            clearInvocations(repo);
            mvc.perform(auth(post("/api/v1/topics")).content("{\"title\":\"t\",\"subjectId\":\"" + c.getKey() + "\"}"))
                    .andExpect(status().isCreated());
            verify(repo).insert(U, "t", "", null, c.getValue());
        }
    }

    @Test @SuppressWarnings("unchecked") void updateSubjectUsesJavaScriptTrim() throws Exception {
        when(repo.update(any(), any(), any())).thenReturn(true);
        assertParentNotWritten(put("/api/v1/topics/" + TID), "{\"title\":\"t\",\"subjectId\":\" \\u00a0 \"}");

        Map<String, String> cases = new java.util.LinkedHashMap<>();
        cases.put("", null);
        cases.put("\\u3000s1\\u00a0", "s1");
        cases.put("\\u001c", "\u001c");
        for (Map.Entry<String, String> c : cases.entrySet()) {
            clearInvocations(repo);
            mvc.perform(auth(put("/api/v1/topics/" + TID)).content("{\"title\":\"t\",\"subjectId\":\"" + c.getKey() + "\"}"))
                    .andExpect(status().isNoContent());
            ArgumentCaptor<Map<String, Object>> cap = ArgumentCaptor.forClass(Map.class);
            verify(repo).update(eq(U), eq(A), cap.capture());
            org.junit.jupiter.api.Assertions.assertTrue(cap.getValue().containsKey("subjectId"));
            assertEquals(c.getValue(), cap.getValue().get("subjectId"));
        }
    }

    @Test void malformedBody400WithoutDetail() throws Exception {
        mvc.perform(auth(post("/api/v1/topics")).content("{nope"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Invalid request body"));
    }

    @Test void oversizedDescription400() throws Exception {
        String big = "a".repeat(1024 * 1024 + 1);
        mvc.perform(auth(post("/api/v1/topics")).content("{\"title\":\"t\",\"description\":\"" + big + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test void listMapsDocuments() throws Exception {
        Document d = new Document("_id", new ObjectId(TID)).append("title", "T").append("description", "x")
                .append("linkedTopics", List.of(new ObjectId("507f1f77bcf86cd799439055")))
                .append("parentTopicId", "p").append("userId", new ObjectId(USER_ID))
                .append("createdAt", new Date(1700000000000L)).append("updatedAt", new Date(1700000000000L));
        when(repo.findAll(new ObjectId(USER_ID))).thenReturn(List.of(d));
        mvc.perform(auth(get("/api/v1/topics")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]._id").value(TID))
                .andExpect(jsonPath("$[0].linkedTopics[0]").value("507f1f77bcf86cd799439055"))
                .andExpect(jsonPath("$[0].parentTopicId").value("p"))
                .andExpect(jsonPath("$[0].subjectId").doesNotExist())
                .andExpect(jsonPath("$[0].userId").doesNotExist())
                .andExpect(jsonPath("$[0].createdAt").value("2023-11-14T22:13:20Z"));
    }

    @Test void getOtherUsersTopicIs404() throws Exception {
        when(repo.findById(any(), any())).thenReturn(Optional.empty());
        mvc.perform(auth(get("/api/v1/topics/" + TID)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Topic not found"));
        verify(repo).findById(new ObjectId(USER_ID), new ObjectId(TID));
    }

    @Test void invalidIdIs400() throws Exception {
        mvc.perform(auth(get("/api/v1/topics/not-an-id"))).andExpect(status().isBadRequest());
    }

    @Test @SuppressWarnings("unchecked") void updateSemantics() throws Exception {
        when(repo.update(any(), any(), any())).thenReturn(true);
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content("{\"title\":\"t\",\"parentTopicId\":\"\",\"subjectId\":\"s1\"}"))
                .andExpect(status().isNoContent());
        ArgumentCaptor<Map<String, Object>> cap = ArgumentCaptor.forClass(Map.class);
        verify(repo).update(eq(new ObjectId(USER_ID)), eq(new ObjectId(TID)), cap.capture());
        Map<String, Object> set = cap.getValue();
        org.junit.jupiter.api.Assertions.assertTrue(set.containsKey("parentTopicId") && set.get("parentTopicId") == null);
        org.junit.jupiter.api.Assertions.assertEquals("s1", set.get("subjectId"));
        org.junit.jupiter.api.Assertions.assertEquals("", set.get("description"));
    }

    @Test void updateAbsentAndBlankParentLeftUntouched() throws Exception {
        when(repo.update(any(), any(), any())).thenReturn(true);
        assertParentNotWritten(put("/api/v1/topics/" + TID), "{\"title\":\"t\"}");
        clearInvocations(repo);
        assertParentNotWritten(put("/api/v1/topics/" + TID), "{\"title\":\"t\",\"parentTopicId\":\" \\u00a0 \"}");
        verify(repo, never()).findById(any(), any());
    }

    @SuppressWarnings("unchecked")
    private void assertParentNotWritten(MockHttpServletRequestBuilder request, String body) throws Exception {
        mvc.perform(auth(request).content(body)).andExpect(status().isNoContent());
        ArgumentCaptor<Map<String, Object>> cap = ArgumentCaptor.forClass(Map.class);
        verify(repo).update(eq(U), eq(A), cap.capture());
        assertEquals("t", cap.getValue().get("title"));
        assertFalse(cap.getValue().containsKey("parentTopicId"));
        assertFalse(cap.getValue().containsKey("subjectId"));
    }

    private static String parentBody(String parent) {
        return "{\"title\":\"t\",\"parentTopicId\":\"" + parent + "\"}";
    }

    /** A -> B -> C, with A currently at the top level. */
    private void stubChain() {
        when(repo.findById(U, A)).thenReturn(Optional.of(child(A)));
        when(repo.findChildren(U, List.of(A))).thenReturn(List.of(child(B)));
        when(repo.findChildren(U, List.of(B))).thenReturn(List.of(child(C)));
        when(repo.findChildren(U, List.of(C))).thenReturn(List.of());
        when(repo.update(any(), any(), any())).thenReturn(true);
    }

    private void assertRejected(String parent, String message) throws Exception {
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content(parentBody(parent)))
                .andExpect(status().isBadRequest())
                .andExpect(content().json("{\"error\":\"" + message + "\"}", true));
        verify(repo, never()).update(any(), any(), any());
    }

    @Test void updateRejectsSelfParent() throws Exception {
        stubChain();
        String message = "A topic cannot be its own parent";
        assertRejected(TID, message);
        assertRejected(TID.toUpperCase(), message);
        assertRejected("  " + TID.toUpperCase() + "\\u00a0", message);
        verify(repo, atLeastOnce()).findById(U, A);
    }

    @Test void updateRejectsDescendantParent() throws Exception {
        stubChain();
        String message = "A topic cannot be moved under one of its subtopics";
        assertRejected(B.toHexString(), message);
        assertRejected(C.toHexString(), message);
        assertRejected(C.toHexString().toUpperCase(), message);
        verify(repo, atLeastOnce()).findById(U, A);
        verify(repo, atLeastOnce()).findChildren(U, List.of(A));
        verify(repo, atLeastOnce()).findChildren(U, List.of(B));
    }

    @Test @SuppressWarnings("unchecked") void updateAllowsOutsideParentStoredLowercase() throws Exception {
        stubChain();
        ObjectId out = new ObjectId("507f1f77bcf86cd7994390d4");
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content(parentBody(" " + out.toHexString().toUpperCase() + " ")))
                .andExpect(status().isNoContent());
        ArgumentCaptor<Map<String, Object>> cap = ArgumentCaptor.forClass(Map.class);
        verify(repo).update(eq(U), eq(A), cap.capture());
        assertEquals(out.toHexString(), cap.getValue().get("parentTopicId"));
    }

    @Test void updateUnchangedParentOnLoopedTopicSkipsChecks() throws Exception {
        when(repo.update(any(), any(), any())).thenReturn(true);
        List<Object[]> cases = List.of(
                new Object[] {B.toHexString(), B.toHexString()},
                new Object[] {TID, TID},
                new Object[] {B.toHexString().toUpperCase(), B.toHexString()},
                new Object[] {B.toHexString(), B.toHexString().toUpperCase()},
                new Object[] {B.toHexString(), B});
        for (Object[] c : cases) {
            clearInvocations(repo);
            when(repo.findById(U, A)).thenReturn(Optional.of(child(A).append("parentTopicId", c[1])));
            assertParentNotWritten(put("/api/v1/topics/" + TID), parentBody((String) c[0]));
            verify(repo, never()).findChildren(any(), any());
        }
    }

    @Test void updateRepairsLoopedTopic() throws Exception {
        when(repo.findById(U, A)).thenReturn(Optional.of(child(A).append("parentTopicId", B.toHexString())));
        when(repo.findChildren(U, List.of(A))).thenReturn(List.of(child(B)));
        when(repo.findChildren(U, List.of(B))).thenReturn(List.of(child(A)));
        when(repo.update(any(), any(), any())).thenReturn(true);
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content(parentBody(""))).andExpect(status().isNoContent());
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content(parentBody(C.toHexString())))
                .andExpect(status().isNoContent());
        verify(repo, times(2)).update(any(), any(), any());
    }

    @Test void updateParentOfMissingTopicIs404() throws Exception {
        when(repo.findById(U, A)).thenReturn(Optional.empty());
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content(parentBody(B.toHexString())))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Topic not found"));
        verify(repo, never()).update(any(), any(), any());
    }

    @Test void updateOversizedSubtreeFailsWithoutWriting() throws Exception {
        List<Document> many = java.util.stream.Stream.generate(() -> child(new ObjectId()))
                .limit(TopicService.MAX_SUBTREE).toList();
        when(repo.findById(U, A)).thenReturn(Optional.of(child(A)));
        when(repo.findChildren(U, List.of(A))).thenReturn(many);
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content(parentBody(B.toHexString())))
                .andExpect(status().isInternalServerError());
        verify(repo, never()).update(any(), any(), any());
    }

    @Test void createStoresParentTrimmedAndLowercased() throws Exception {
        when(repo.insert(any(), any(), any(), any(), any())).thenReturn(A);
        mvc.perform(auth(post("/api/v1/topics")).content(parentBody(" " + B.toHexString().toUpperCase() + " ")))
                .andExpect(status().isCreated());
        verify(repo).insert(U, "t", "", B.toHexString(), null);
    }

    @Test void updateMissingIs404AndBlankTitle400() throws Exception {
        when(repo.update(any(), any(), any())).thenReturn(false);
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content("{\"title\":\"t\"}"))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Topic not found"));
        mvc.perform(auth(put("/api/v1/topics/" + TID)).content("{\"title\":\"\"}")).andExpect(status().isBadRequest());
    }

    private static final ObjectId U = new ObjectId(USER_ID);
    private static final ObjectId A = new ObjectId(TID);
    private static final ObjectId B = new ObjectId("507f1f77bcf86cd7994390b2");
    private static final ObjectId C = new ObjectId("507f1f77bcf86cd7994390c3");

    private static Document child(ObjectId id) {
        return new Document("_id", id);
    }

    @Test void deleteCascadesInOrderAndReturnsCvInfo() throws Exception {
        when(repo.findById(U, A)).thenReturn(Optional.of(child(A).append("source", "cv").append("cvKey", "react")));
        when(repo.findChildren(U, List.of(A))).thenReturn(List.of());
        when(repo.deleteMany(U, List.of(A))).thenReturn(1L);
        mvc.perform(auth(delete("/api/v1/topics/" + TID)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.source").value("cv"))
                .andExpect(jsonPath("$.cvKey").value("react")).andExpect(jsonPath("$.cvKeys[0]").value("react"));
        var order = inOrder(repo);
        order.verify(repo).findById(U, A);
        order.verify(repo).findChildren(U, List.of(A));
        order.verify(repo).pullLinkedTopics(U, List.of(A));
        order.verify(repo).deleteNotes(U, List.of(A));
        order.verify(repo).pullSharedTopics(U, List.of(A));
        order.verify(repo).deleteMany(U, List.of(A));
    }

    @Test void deleteRemovesWholeSubtreeAndReturnsEveryCvKey() throws Exception {
        List<ObjectId> all = List.of(A, B, C);
        when(repo.findById(U, A)).thenReturn(Optional.of(child(A)));
        when(repo.findChildren(U, List.of(A))).thenReturn(List.of(child(B).append("source", "cv").append("cvKey", "go")));
        when(repo.findChildren(U, List.of(B))).thenReturn(List.of(child(C).append("source", "cv").append("cvKey", "sql")));
        when(repo.findChildren(U, List.of(C))).thenReturn(List.of());
        when(repo.deleteMany(U, all)).thenReturn(3L);
        mvc.perform(auth(delete("/api/v1/topics/" + TID)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.source").doesNotExist())
                .andExpect(jsonPath("$.cvKey").doesNotExist())
                .andExpect(jsonPath("$.cvKeys", org.hamcrest.Matchers.contains("go", "sql")));
        verify(repo).pullLinkedTopics(U, all);
        verify(repo).deleteNotes(U, all);
        verify(repo).pullSharedTopics(U, all);
        verify(repo).deleteMany(U, all);
    }

    @Test void deleteTerminatesOnParentCycle() throws Exception {
        when(repo.findById(U, A)).thenReturn(Optional.of(child(A)));
        when(repo.findChildren(U, List.of(A))).thenReturn(List.of(child(B)));
        when(repo.findChildren(U, List.of(B))).thenReturn(List.of(child(A)));
        when(repo.deleteMany(U, List.of(A, B))).thenReturn(2L);
        mvc.perform(auth(delete("/api/v1/topics/" + TID))).andExpect(status().isOk()).andExpect(content().json("{}"));
        verify(repo, times(2)).findChildren(any(), any());
        verify(repo).deleteMany(U, List.of(A, B));
    }

    @Test void deleteOversizedSubtreeFailsWithoutWriting() throws Exception {
        List<Document> many = java.util.stream.Stream.generate(() -> child(new ObjectId()))
                .limit(TopicService.MAX_SUBTREE).toList();
        when(repo.findById(U, A)).thenReturn(Optional.of(child(A)));
        when(repo.findChildren(U, List.of(A))).thenReturn(many);
        mvc.perform(auth(delete("/api/v1/topics/" + TID))).andExpect(status().isInternalServerError());
        verify(repo, never()).deleteMany(any(), any());
        verify(repo, never()).deleteNotes(any(), any());
    }

    @Test void deleteMissingTopicIs404AndWritesNothing() throws Exception {
        when(repo.findById(U, A)).thenReturn(Optional.empty());
        mvc.perform(auth(delete("/api/v1/topics/" + TID)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Topic not found"));
        verify(repo, never()).findChildren(any(), any());
        verify(repo, never()).pullLinkedTopics(any(), any());
        verify(repo, never()).deleteNotes(any(), any());
        verify(repo, never()).pullSharedTopics(any(), any());
        verify(repo, never()).deleteMany(any(), any());
    }

    @Test void deletePlainTopicReturnsEmptyObjectAndRaced404() throws Exception {
        when(repo.findById(U, A)).thenReturn(Optional.of(child(A).append("title", "x")));
        when(repo.deleteMany(U, List.of(A))).thenReturn(1L);
        mvc.perform(auth(delete("/api/v1/topics/" + TID))).andExpect(status().isOk()).andExpect(content().json("{}"));
        when(repo.deleteMany(U, List.of(A))).thenReturn(0L);
        mvc.perform(auth(delete("/api/v1/topics/" + TID)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Topic not found"));
    }

    @Test void repositoryFailureIs500WithoutDetail() throws Exception {
        when(repo.findAll(any())).thenThrow(new RuntimeException("mongodb://user:leaky@host"));
        mvc.perform(auth(get("/api/v1/topics")))
                .andExpect(status().isInternalServerError())
                .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("leaky"))));
    }
}
