package com.denotes.api.subjects;

import static com.denotes.api.TestTokens.USER_ID;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.denotes.api.ApiTestBase;
import com.denotes.api.TestTokens;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class SubjectControllerTest extends ApiTestBase {
    static final String SID = "507f1f77bcf86cd799439099";
    @Autowired MockMvc mvc;
    @MockitoBean SubjectRepository repo;

    @BeforeEach void reset() { clearInvocations(repo); }

    private MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder b) {
        return b.header("Authorization", "Bearer " + TestTokens.valid()).contentType(MediaType.APPLICATION_JSON);
    }

    @Test void createStoresAsReceivedAndReturns201() throws Exception {
        when(repo.insert(any(), any(), any(), any())).thenReturn(new ObjectId(SID));
        mvc.perform(auth(post("/api/v1/subjects")).content("{\"title\":\" T \",\"description\":\"\",\"color\":\"#6366f1\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(SID));
        verify(repo).insert(new ObjectId(USER_ID), " T ", "", "#6366f1");
    }

    @Test void blankTitleIs400BeforeAnyRepositoryCall() throws Exception {
        mvc.perform(auth(post("/api/v1/subjects")).content("{\"title\":\"  \"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Title is required"));
        mvc.perform(auth(put("/api/v1/subjects/" + SID)).content("{}")).andExpect(status().isBadRequest());
        verifyNoInteractions(repo);
    }

    @Test void oversized400() throws Exception {
        String big = "a".repeat(1024 * 1024 + 1);
        mvc.perform(auth(post("/api/v1/subjects")).content("{\"title\":\"t\",\"description\":\"" + big + "\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Subject is too large"));
    }

    @Test void listMapsDefaultsAndCvSourceOnlyWhenStoredCv() throws Exception {
        Document full = new Document("_id", new ObjectId(SID)).append("title", "A").append("description", "d")
                .append("color", "#fff").append("source", "cv").append("cvKey", "k").append("userId", new ObjectId(USER_ID))
                .append("createdAt", new Date(1700000000000L)).append("updatedAt", new Date(1700000000000L));
        Document sparse = new Document("_id", new ObjectId("507f1f77bcf86cd799439098")).append("title", "B")
                .append("description", "").append("color", "").append("source", "other");
        when(repo.findAll(new ObjectId(USER_ID))).thenReturn(List.of(full, sparse));
        mvc.perform(auth(get("/api/v1/subjects")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].source").value("cv"))
                .andExpect(jsonPath("$[0].cvKey").doesNotExist())
                .andExpect(jsonPath("$[0].userId").doesNotExist())
                .andExpect(jsonPath("$[0].createdAt").value("2023-11-14T22:13:20Z"))
                .andExpect(jsonPath("$[1].description").value(""))
                .andExpect(jsonPath("$[1].color").value("#6366f1"))
                .andExpect(jsonPath("$[1].source").doesNotExist())
                .andExpect(jsonPath("$[1].createdAt").doesNotExist());
    }

    @Test void getMissingIs404AndInvalidId400() throws Exception {
        when(repo.findById(any(), any())).thenReturn(Optional.empty());
        mvc.perform(auth(get("/api/v1/subjects/" + SID))).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Subject not found"));
        verify(repo).findById(new ObjectId(USER_ID), new ObjectId(SID));
        mvc.perform(auth(get("/api/v1/subjects/nope"))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid id"));
    }

    @Test void updateIs204Or404() throws Exception {
        when(repo.update(any(), any(), any(), any(), any())).thenReturn(true);
        mvc.perform(auth(put("/api/v1/subjects/" + SID)).content("{\"title\":\"t\",\"description\":\"d\",\"color\":\"c\"}"))
                .andExpect(status().isNoContent());
        verify(repo).update(new ObjectId(USER_ID), new ObjectId(SID), "t", "d", "c");
        when(repo.update(any(), any(), any(), any(), any())).thenReturn(false);
        mvc.perform(auth(put("/api/v1/subjects/" + SID)).content("{\"title\":\"t\"}"))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Subject not found"));
    }

    @Test void deletePassesRawIdAndMaps204404() throws Exception {
        when(repo.deleteSubject(new ObjectId(USER_ID), SID)).thenReturn(true);
        mvc.perform(auth(delete("/api/v1/subjects/" + SID))).andExpect(status().isNoContent()).andExpect(content().string(""));
        when(repo.deleteSubject(new ObjectId(USER_ID), SID)).thenReturn(false);
        mvc.perform(auth(delete("/api/v1/subjects/" + SID))).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Subject not found"));
    }

    @Test void deleteInvalidIdReachesRepositoryWhichUnsetsThen400() throws Exception {
        when(repo.deleteSubject(new ObjectId(USER_ID), "nope"))
                .thenThrow(new com.denotes.api.error.ApiException(400, "Invalid id"));
        mvc.perform(auth(delete("/api/v1/subjects/nope"))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid id"));
        verify(repo).deleteSubject(new ObjectId(USER_ID), "nope");
    }
}
