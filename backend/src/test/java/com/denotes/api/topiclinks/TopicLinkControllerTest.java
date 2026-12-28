package com.denotes.api.topiclinks;

import static com.denotes.api.TestTokens.USER_ID;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.denotes.api.ApiTestBase;
import com.denotes.api.TestTokens;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class TopicLinkControllerTest extends ApiTestBase {
    static final String A = "507f1f77bcf86cd7994390aa";
    static final String B = "507f1f77bcf86cd7994390bb";
    final ObjectId user = new ObjectId(USER_ID), a = new ObjectId(A), b = new ObjectId(B);
    @Autowired MockMvc mvc;
    @MockitoBean TopicLinkRepository repo;

    @BeforeEach void reset() { clearInvocations(repo); }

    private MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder r) {
        return r.header("Authorization", "Bearer " + TestTokens.valid()).contentType(MediaType.APPLICATION_JSON);
    }

    private String body(String x, String y) { return "{\"topicId\":\"" + x + "\",\"linkedTopicId\":\"" + y + "\"}"; }

    @Test void linkAddsBothDirectionsInOrder() throws Exception {
        when(repo.owns(user, a)).thenReturn(true);
        when(repo.owns(user, b)).thenReturn(true);
        mvc.perform(auth(post("/api/v1/topic-links")).content(body(A, B)))
                .andExpect(status().isNoContent()).andExpect(content().string(""));
        InOrder o = inOrder(repo);
        o.verify(repo).addLink(user, a, b);
        o.verify(repo).addLink(user, b, a);
    }

    @Test void linkIsIdempotentOnRepeat() throws Exception {
        when(repo.owns(any(), any())).thenReturn(true);
        mvc.perform(auth(post("/api/v1/topic-links")).content(body(A, B))).andExpect(status().isNoContent());
        mvc.perform(auth(post("/api/v1/topic-links")).content(body(A, B))).andExpect(status().isNoContent());
        verify(repo, times(4)).addLink(any(), any(), any());
    }

    @Test void selfLinkInAnyHexCaseIs400WithNoLookupOrWrite() throws Exception {
        when(repo.owns(any(), any())).thenReturn(true);
        String upper = A.toUpperCase();
        for (String[] pair : new String[][] {{A, A}, {A, upper}, {upper, A}}) {
            mvc.perform(auth(post("/api/v1/topic-links")).content(body(pair[0], pair[1])))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("A topic cannot be linked to itself"));
        }
        verify(repo, never()).owns(any(), any());
        verify(repo, never()).addLink(any(), any(), any());
    }

    @Test void uppercaseDistinctIdsLinkTheSameObjectIds() throws Exception {
        when(repo.owns(any(), any())).thenReturn(true);
        mvc.perform(auth(post("/api/v1/topic-links")).content(body(A, B))).andExpect(status().isNoContent());
        mvc.perform(auth(post("/api/v1/topic-links")).content(body(A.toUpperCase(), B.toUpperCase())))
                .andExpect(status().isNoContent());
        verify(repo, times(2)).addLink(user, a, b);
        verify(repo, times(2)).addLink(user, b, a);
    }

    @Test void unlinkAcceptsASelfPairSoItCanBeRemoved() throws Exception {
        mvc.perform(auth(delete("/api/v1/topic-links/" + A + "/" + A))).andExpect(status().isNoContent());
        verify(repo, times(2)).removeLink(user, a, a);
    }

    @Test void foreignOrMissingTopicIs404WithNoWrite() throws Exception {
        when(repo.owns(user, a)).thenReturn(true);
        when(repo.owns(user, b)).thenReturn(false);
        mvc.perform(auth(post("/api/v1/topic-links")).content(body(A, B)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Topic not found"));
        verify(repo, never()).addLink(any(), any(), any());
    }

    @Test void invalidIdIs400BeforeAnyWrite() throws Exception {
        mvc.perform(auth(post("/api/v1/topic-links")).content(body(A, "nope")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Invalid id"));
        mvc.perform(auth(post("/api/v1/topic-links")).content("{}")).andExpect(status().isBadRequest());
        mvc.perform(auth(delete("/api/v1/topic-links/nope/" + B))).andExpect(status().isBadRequest());
        verify(repo, never()).addLink(any(), any(), any());
        verify(repo, never()).removeLink(any(), any(), any());
    }

    @Test void unlinkPullsBothDirectionsAndSucceedsWithoutExistenceCheck() throws Exception {
        mvc.perform(auth(delete("/api/v1/topic-links/" + A + "/" + B))).andExpect(status().isNoContent());
        InOrder o = inOrder(repo);
        o.verify(repo).removeLink(user, a, b);
        o.verify(repo).removeLink(user, b, a);
        verify(repo, never()).owns(any(), any());
    }
}
