package com.denotes.api.security;

import static com.denotes.api.TestTokens.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.denotes.api.ApiTestBase;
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
}
