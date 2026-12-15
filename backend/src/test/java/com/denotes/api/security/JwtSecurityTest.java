package com.denotes.api.security;

import static com.denotes.api.TestTokens.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.denotes.api.ApiTestBase;
import com.denotes.api.notes.NoteRepository;
import com.denotes.api.topics.TopicRepository;
import com.nimbusds.jose.JWSAlgorithm;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

class JwtSecurityTest extends ApiTestBase {
    @Autowired MockMvc mvc;
    @MockitoBean TopicRepository repo;
    @MockitoBean NoteRepository noteRepo;
    @MockitoBean com.denotes.api.dailypractice.DailyPracticeRepository dailyPracticeRepo;
    @MockitoBean com.denotes.api.subjects.SubjectRepository subjectRepo;
    @MockitoBean com.denotes.api.tasks.TaskRepository taskRepo;
    @MockitoBean com.denotes.api.topiclinks.TopicLinkRepository topicLinkRepo;

    private ResultActions call(String token) throws Exception {
        var req = get("/api/v1/topics");
        if (token != null) req = req.header("Authorization", "Bearer " + token);
        return mvc.perform(req);
    }

    private void assertRejected(String token) throws Exception {
        call(token).andExpect(status().isUnauthorized())
                .andExpect(header().string("WWW-Authenticate", "Bearer"))
                .andExpect(content().string(""));
    }

    @Test void validTokenPasses() throws Exception {
        org.mockito.Mockito.when(repo.findAll(org.mockito.ArgumentMatchers.any())).thenReturn(List.of());
        call(valid()).andExpect(status().isOk());
    }

    @Test void previousSecretStillAccepted() throws Exception {
        org.mockito.Mockito.when(repo.findAll(org.mockito.ArgumentMatchers.any())).thenReturn(List.of());
        call(build(PREVIOUS_SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "denotes-java-api", 60, 0)))
                .andExpect(status().isOk());
    }

    @Test void missingToken() throws Exception { assertRejected(null); }

    @Test void garbageToken() throws Exception { assertRejected("not.a.jwt"); }

    @Test void badSignature() throws Exception {
        assertRejected(build("another-dummy-secret-another-dummy-0000", JWSAlgorithm.HS256,
                claims(USER_ID, "denotes-web", "denotes-java-api", 60, 0)));
    }

    @Test void wrongAudience() throws Exception {
        assertRejected(build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "someone-else", 60, 0)));
    }

    @Test void wrongIssuer() throws Exception {
        assertRejected(build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "evil", "denotes-java-api", 60, 0)));
    }

    @Test void expired() throws Exception {
        assertRejected(build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "denotes-java-api", -60, -120)));
    }

    @Test void missingExp() throws Exception {
        assertRejected(build(SECRET, JWSAlgorithm.HS256,
                claims(USER_ID, "denotes-web", "denotes-java-api", 60, 0).expirationTime(null)));
    }

    @Test void algNone() throws Exception { assertRejected(none()); }

    @Test void nonHs256() throws Exception {
        assertRejected(build(SECRET + SECRET, JWSAlgorithm.HS512, claims(USER_ID, "denotes-web", "denotes-java-api", 60, 0)));
    }

    @Test void badSub() throws Exception {
        assertRejected(build(SECRET, JWSAlgorithm.HS256, claims("not-an-object-id", "denotes-web", "denotes-java-api", 60, 0)));
        assertRejected(build(SECRET, JWSAlgorithm.HS256, claims("507f1f77bcf86cd79943901", "denotes-web", "denotes-java-api", 60, 0)));
    }

    @Test void notesRoutesRequireValidToken() throws Exception {
        String id = "507f1f77bcf86cd799439099";
        var bad = List.of(
                build(SECRET, JWSAlgorithm.HS256, claims("not-an-object-id", "denotes-web", "denotes-java-api", 60, 0)),
                build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "denotes-java-api", -60, -120)),
                build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "someone-else", 60, 0)),
                build("another-dummy-secret-another-dummy-0000", JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "denotes-java-api", 60, 0)),
                "not.a.jwt");
        var reqs = List.of(
                (java.util.function.Supplier<org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder>) () -> get("/api/v1/notes"),
                () -> get("/api/v1/notes/" + id),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/notes").contentType("application/json").content("{\"title\":\"t\"}"),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/notes/" + id).contentType("application/json").content("{\"title\":\"t\"}"),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/v1/notes/" + id));
        for (var r : reqs) {
            mvc.perform(r.get()).andExpect(status().isUnauthorized()).andExpect(content().string(""));
            for (String t : bad) {
                mvc.perform(r.get().header("Authorization", "Bearer " + t)).andExpect(status().isUnauthorized()).andExpect(content().string(""));
            }
        }
        org.mockito.Mockito.verifyNoInteractions(noteRepo);
    }

    @Test void dailyPracticeRoutesRequireValidToken() throws Exception {
        String day = "2026-12-15";
        var bad = List.of(
                build(SECRET, JWSAlgorithm.HS256, claims("not-an-object-id", "denotes-web", "denotes-java-api", 60, 0)),
                build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "denotes-java-api", -60, -120)),
                build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "someone-else", 60, 0)),
                build("another-dummy-secret-another-dummy-0000", JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "denotes-java-api", 60, 0)),
                "not.a.jwt");
        var reqs = List.of(
                (java.util.function.Supplier<org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder>) () -> get("/api/v1/daily-practice/days/" + day),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/daily-practice/days/" + day + "/open"),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/daily-practice/days/" + day + "/complete").contentType("application/json").content("{\"answer\":\"x\",\"score\":5,\"feedback\":\"f\"}"));
        for (var r : reqs) {
            mvc.perform(r.get()).andExpect(status().isUnauthorized()).andExpect(content().string(""));
            for (String t : bad) {
                mvc.perform(r.get().header("Authorization", "Bearer " + t)).andExpect(status().isUnauthorized()).andExpect(content().string(""));
            }
        }
        org.mockito.Mockito.verifyNoInteractions(dailyPracticeRepo);
    }

    @Test void coreDataRoutesRequireValidToken() throws Exception {
        String id = "507f1f77bcf86cd799439099";
        var bad = List.of(
                build(SECRET, JWSAlgorithm.HS256, claims("not-an-object-id", "denotes-web", "denotes-java-api", 60, 0)),
                build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "denotes-java-api", -60, -120)),
                build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "someone-else", 60, 0)),
                build("another-dummy-secret-another-dummy-0000", JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "denotes-java-api", 60, 0)),
                "not.a.jwt");
        String json = "{\"title\":\"t\"}";
        var reqs = List.of(
                (java.util.function.Supplier<org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder>) () -> get("/api/v1/subjects"),
                () -> get("/api/v1/subjects/" + id),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/subjects").contentType("application/json").content(json),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/subjects/" + id).contentType("application/json").content(json),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/v1/subjects/" + id),
                () -> get("/api/v1/tasks"),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/tasks").contentType("application/json").content(json),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/tasks/" + id).contentType("application/json").content(json),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/tasks/" + id + "/completed").contentType("application/json").content("{\"completed\":true}"),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/v1/tasks/" + id),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/topic-links").contentType("application/json").content("{\"topicId\":\"" + id + "\",\"linkedTopicId\":\"" + id + "\"}"),
                () -> org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/v1/topic-links/" + id + "/" + id));
        for (var r : reqs) {
            mvc.perform(r.get()).andExpect(status().isUnauthorized()).andExpect(content().string(""));
            for (String t : bad) {
                mvc.perform(r.get().header("Authorization", "Bearer " + t)).andExpect(status().isUnauthorized()).andExpect(content().string(""));
            }
        }
        org.mockito.Mockito.verifyNoInteractions(subjectRepo, taskRepo, topicLinkRepo);
    }
}
