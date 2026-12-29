package com.denotes.api.notes;

import static com.denotes.api.TestTokens.USER_ID;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.denotes.api.ApiTestBase;
import com.denotes.api.TestTokens;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class NoteControllerTest extends ApiTestBase {
    static final String NID = "507f1f77bcf86cd799439099";
    @Autowired MockMvc mvc;
    @MockitoBean NoteRepository repo;

    @BeforeEach void reset() { clearInvocations(repo); }

    private MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder b) {
        return b.header("Authorization", "Bearer " + TestTokens.valid()).contentType(MediaType.APPLICATION_JSON);
    }

    @Test void createReturns201StoresAsReceived() throws Exception {
        when(repo.insert(any(), any(), any(), any(), any(), any())).thenReturn(new ObjectId(NID));
        mvc.perform(auth(post("/api/v1/notes")).content("{\"title\":\" Hi \",\"topicId\":\" \"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(NID));
        verify(repo).insert(new ObjectId(USER_ID), " Hi ", "", "", "", null);
    }

    @Test void createPassesTranscriptionAndTopic() throws Exception {
        when(repo.insert(any(), any(), any(), any(), any(), any())).thenReturn(new ObjectId(NID));
        mvc.perform(auth(post("/api/v1/notes")).content("{\"title\":\"t\",\"content\":\"c\",\"summary\":\"s\",\"transcription\":\"x\",\"topicId\":\"tp\"}"))
                .andExpect(status().isCreated());
        verify(repo).insert(new ObjectId(USER_ID), "t", "c", "s", "x", "tp");
    }

    @Test void blankTitle400() throws Exception {
        mvc.perform(auth(post("/api/v1/notes")).content("{\"title\":\"   \"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Title is required"));
        mvc.perform(auth(post("/api/v1/notes")).content("{}")).andExpect(status().isBadRequest());
        mvc.perform(auth(put("/api/v1/notes/" + NID)).content("{\"title\":\"\"}")).andExpect(status().isBadRequest());
        verifyNoInteractions(repo);
    }

    @Test void oversized400() throws Exception {
        String big = "a".repeat(1024 * 1024 + 1);
        mvc.perform(auth(post("/api/v1/notes")).content("{\"title\":\"t\",\"content\":\"" + big + "\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Note is too large"));
    }

    @Test void exactlyOneMebibyteAcceptedOnCreateAndUpdate() throws Exception {
        when(repo.insert(any(), any(), any(), any(), any(), any())).thenReturn(new ObjectId(NID));
        when(repo.update(any(), any(), any(), any(), any(), any())).thenReturn(true);
        String max = "a".repeat(1024 * 1024);
        String body = "{\"title\":\"t\",\"content\":\"" + max + "\"}";
        mvc.perform(auth(post("/api/v1/notes")).content(body)).andExpect(status().isCreated());
        mvc.perform(auth(put("/api/v1/notes/" + NID)).content(body)).andExpect(status().isNoContent());
        verify(repo).insert(new ObjectId(USER_ID), "t", max, "", "", null);
        verify(repo).update(new ObjectId(USER_ID), new ObjectId(NID), "t", max, "", null);
    }

    @Test void limitCountsUtf8BytesNotCharacters() throws Exception {
        String body = "{\"title\":\"t\",\"content\":\"" + "\u00e9".repeat(512 * 1024 + 1) + "\"}";
        byte[] utf8 = body.getBytes(java.nio.charset.StandardCharsets.UTF_8);
        mvc.perform(auth(post("/api/v1/notes")).content(utf8))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Note is too large"));
        mvc.perform(auth(put("/api/v1/notes/" + NID)).content(utf8))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Note is too large"));
        verifyNoInteractions(repo);
    }

    @Test void listMapsDocumentsWithDefaults() throws Exception {
        Document full = new Document("_id", new ObjectId(NID)).append("title", "T").append("content", "c")
                .append("summary", "s").append("transcription", "tr").append("topicId", "tp")
                .append("userId", new ObjectId(USER_ID))
                .append("createdAt", new Date(1700000000000L)).append("updatedAt", new Date(1700000000000L));
        Document sparse = new Document("_id", new ObjectId("507f1f77bcf86cd799439098")).append("title", "U")
                .append("topicId", null);
        when(repo.findAll(new ObjectId(USER_ID))).thenReturn(List.of(full, sparse));
        mvc.perform(auth(get("/api/v1/notes")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]._id").value(NID))
                .andExpect(jsonPath("$[0].topicId").value("tp"))
                .andExpect(jsonPath("$[0].userId").doesNotExist())
                .andExpect(jsonPath("$[0].createdAt").value("2023-11-14T22:13:20Z"))
                .andExpect(jsonPath("$[1].content").value(""))
                .andExpect(jsonPath("$[1].summary").value(""))
                .andExpect(jsonPath("$[1].transcription").value(""))
                .andExpect(jsonPath("$[1].topicId").doesNotExist())
                .andExpect(jsonPath("$[1].createdAt").doesNotExist());
    }

    @Test void getOtherUsersNoteIs404AndInvalidId400() throws Exception {
        when(repo.findById(any(), any())).thenReturn(Optional.empty());
        mvc.perform(auth(get("/api/v1/notes/" + NID)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Note not found"));
        verify(repo).findById(new ObjectId(USER_ID), new ObjectId(NID));
        mvc.perform(auth(get("/api/v1/notes/not-an-id"))).andExpect(status().isBadRequest());
    }

    @Test void getReturnsNote() throws Exception {
        when(repo.findById(any(), any())).thenReturn(Optional.of(new Document("_id", new ObjectId(NID)).append("title", "T")));
        mvc.perform(auth(get("/api/v1/notes/" + NID))).andExpect(status().isOk()).andExpect(jsonPath("$.title").value("T"));
    }

    @Test void updateSetsTopicNullWhenAbsentOrBlank() throws Exception {
        when(repo.update(any(), any(), any(), any(), any(), any())).thenReturn(true);
        mvc.perform(auth(put("/api/v1/notes/" + NID)).content("{\"title\":\"t\",\"transcription\":\"ignored\"}"))
                .andExpect(status().isNoContent());
        verify(repo).update(new ObjectId(USER_ID), new ObjectId(NID), "t", "", "", null);
        mvc.perform(auth(put("/api/v1/notes/" + NID)).content("{\"title\":\"t\",\"content\":\"c\",\"summary\":\"s\",\"topicId\":\"tp\"}"))
                .andExpect(status().isNoContent());
        verify(repo).update(new ObjectId(USER_ID), new ObjectId(NID), "t", "c", "s", "tp");
    }

    @Test void updateMissingIs404() throws Exception {
        when(repo.update(any(), any(), any(), any(), any(), any())).thenReturn(false);
        mvc.perform(auth(put("/api/v1/notes/" + NID)).content("{\"title\":\"t\"}"))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Note not found"));
    }

    @Test void deleteIs204WithNoBodyAnd404WhenMissing() throws Exception {
        ObjectId u = new ObjectId(USER_ID), n = new ObjectId(NID);
        when(repo.delete(u, n)).thenReturn(true);
        mvc.perform(auth(delete("/api/v1/notes/" + NID))).andExpect(status().isNoContent()).andExpect(content().string(""));
        when(repo.delete(u, n)).thenReturn(false);
        mvc.perform(auth(delete("/api/v1/notes/" + NID)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Note not found"));
    }

    @Test void notesSourcesUseSharedHelpersAndNoSideEffects() throws Exception {
        try (var files = Files.list(Path.of("src/main/java/com/denotes/api/notes"))) {
            for (Path p : files.toList()) {
                String src = Files.readString(p);
                Assertions.assertFalse(src.contains("static ObjectId oid") || src.contains("ObjectId oid("), p + " has private oid");
                Assertions.assertFalse(src.contains("String iso("), p + " has private iso");
                Assertions.assertFalse(src.toLowerCase().contains("reindex") || src.contains("revalidate"), p + " side effect");
                Assertions.assertFalse(src.contains("log."), p + " logs");
            }
        }
    }
}
