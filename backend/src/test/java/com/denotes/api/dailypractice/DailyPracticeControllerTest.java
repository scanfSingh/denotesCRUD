package com.denotes.api.dailypractice;

import static com.denotes.api.TestTokens.USER_ID;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.denotes.api.ApiTestBase;
import com.denotes.api.TestTokens;
import com.denotes.api.dailypractice.Streaks.StreakState;
import java.time.Instant;
import java.util.Date;
import java.util.List;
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

class DailyPracticeControllerTest extends ApiTestBase {
    static final ObjectId USER = new ObjectId(USER_ID);
    static final String OTHER = "507f1f77bcf86cd799439022";
    final String today = IstDays.dayKey(Instant.now());
    final String ANSWER = "a".repeat(30);

    @Autowired MockMvc mvc;
    @MockitoBean DailyPracticeRepository repo;

    @BeforeEach void reset() { clearInvocations(repo); }

    private MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder b) {
        return b.header("Authorization", "Bearer " + TestTokens.valid()).contentType(MediaType.APPLICATION_JSON);
    }

    private Document assigned(String day) {
        return new Document("userId", USER).append("day", day).append("topic", "Git").append("question", "Q?")
                .append("status", "assigned").append("createdAt", new Date());
    }

    private Document completed(String day) {
        return assigned(day).append("status", "completed").append("answer", ANSWER).append("score", 7)
                .append("feedback", "ok").append("completedAt", new Date());
    }

    private String body(String answer, String score, String feedback) {
        return "{\"answer\":\"" + answer + "\",\"score\":" + score + ",\"feedback\":" + feedback + "}";
    }

    // ---- open

    @Test void openExistingDayReturnsItUnchangedWithStreakAndNeverAssigns() throws Exception {
        when(repo.findDay(USER, today)).thenReturn(Optional.of(assigned(today)));
        when(repo.findStreak(USER)).thenReturn(Optional.of(new StreakState(3, 5, today)));
        mvc.perform(auth(post("/api/v1/daily-practice/days/" + today + "/open")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.day.topic").value("Git"))
                .andExpect(jsonPath("$.day.status").value("assigned"))
                .andExpect(jsonPath("$.day.score").doesNotExist())
                .andExpect(jsonPath("$.day.answer").doesNotExist())
                .andExpect(jsonPath("$.streak.current").value(3))
                .andExpect(jsonPath("$.streak.best").value(5))
                .andExpect(jsonPath("$.won").doesNotExist());
        verify(repo, never()).assignDay(any(), any(), any(), any());
    }

    @Test void openOnAMissAssignsThePickedQuestionAndReturnsNullStreak() throws Exception {
        when(repo.findDay(USER, today)).thenReturn(Optional.empty());
        when(repo.findStreak(USER)).thenReturn(Optional.empty());
        when(repo.cvTopicTitles(USER)).thenReturn(List.of("CV Topic"));
        when(repo.topicTitles(USER)).thenReturn(List.of("Own"));
        when(repo.latestRole(USER)).thenReturn("Backend");
        when(repo.assignDay(eq(USER), eq(today), anyString(), anyString()))
                .thenAnswer(i -> assigned(today).append("topic", i.getArgument(2)).append("question", i.getArgument(3)));
        mvc.perform(auth(post("/api/v1/daily-practice/days/" + today + "/open")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.day.topic").value("CV Topic"))
                .andExpect(jsonPath("$.streak").value(org.hamcrest.Matchers.nullValue()));
        var expected = QuestionPicker.pick(new QuestionPicker.PickInput(USER_ID, today, List.of("CV Topic"),
                List.of("Own"), "Backend"));
        verify(repo).assignDay(USER, today, expected.topic(), expected.question());
    }

    @Test void openReadFailureFailsTheRequestAndAssignsNothing() throws Exception {
        when(repo.findDay(USER, today)).thenThrow(new IllegalStateException("boom"));
        mvc.perform(auth(post("/api/v1/daily-practice/days/" + today + "/open")))
                .andExpect(status().isInternalServerError()).andExpect(jsonPath("$.error").value("Internal error"));
        verify(repo, never()).assignDay(any(), any(), any(), any());
    }

    // ---- get

    @Test void getReturnsDayAndStreak() throws Exception {
        when(repo.findDay(USER, today)).thenReturn(Optional.of(completed(today)));
        when(repo.findStreak(USER)).thenReturn(Optional.of(new StreakState(1, 1, today)));
        mvc.perform(auth(get("/api/v1/daily-practice/days/" + today)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.day.status").value("completed"))
                .andExpect(jsonPath("$.day.score").value(7))
                .andExpect(jsonPath("$.day.feedback").value("ok"))
                .andExpect(jsonPath("$.day.answer").doesNotExist())
                .andExpect(jsonPath("$.streak.lastDay").value(today));
    }

    @Test void getMissing404HasExactText() throws Exception {
        when(repo.findDay(USER, today)).thenReturn(Optional.empty());
        mvc.perform(auth(get("/api/v1/daily-practice/days/" + today)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Day not found"));
    }

    @Test void userScopedOtherUsersDayIsNotVisible() throws Exception {
        when(repo.findDay(USER, today)).thenReturn(Optional.empty());
        when(repo.findDay(new ObjectId(OTHER), today)).thenReturn(Optional.of(assigned(today)));
        mvc.perform(auth(get("/api/v1/daily-practice/days/" + today))).andExpect(status().isNotFound());
        mvc.perform(auth(post("/api/v1/daily-practice/days/" + today + "/complete"))
                        .content(body(ANSWER, "5", "\"f\"")))
                .andExpect(status().isNotFound());
        verify(repo, never()).findDay(eq(new ObjectId(OTHER)), any());
        verify(repo, never()).upsertStreak(any(), any());
    }

    // ---- day validation

    @Test void badOrOutOfWindowDay400() throws Exception {
        String far = IstDays.addDays(today, 3);
        String past = IstDays.addDays(today, -3);
        for (String d : new String[]{"nope", "2026-02-30", "2026-2-1", far, past}) {
            mvc.perform(auth(get("/api/v1/daily-practice/days/" + d)))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Invalid day"));
            mvc.perform(auth(post("/api/v1/daily-practice/days/" + d + "/open"))).andExpect(status().isBadRequest());
            mvc.perform(auth(post("/api/v1/daily-practice/days/" + d + "/complete")).content(body(ANSWER, "5", "\"f\"")))
                    .andExpect(status().isBadRequest());
        }
        verifyNoInteractions(repo);
        when(repo.findDay(any(), anyString())).thenReturn(Optional.empty());
        mvc.perform(auth(get("/api/v1/daily-practice/days/" + IstDays.addDays(today, 2)))).andExpect(status().isNotFound());
    }

    // ---- complete

    @Test void completeWinnerWritesStreakOnceAndReturnsWonTrue() throws Exception {
        when(repo.completeDay(USER, today, ANSWER, 7, "good")).thenReturn(Optional.of(completed(today)));
        when(repo.findStreak(USER)).thenReturn(Optional.of(new StreakState(2, 4, IstDays.addDays(today, -1))));
        mvc.perform(auth(post("/api/v1/daily-practice/days/" + today + "/complete")).content(body(ANSWER, "7", "\"good\"")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.won").value(true))
                .andExpect(jsonPath("$.day.status").value("completed"))
                .andExpect(jsonPath("$.day.answer").doesNotExist())
                .andExpect(jsonPath("$.streak.current").value(3))
                .andExpect(jsonPath("$.streak.best").value(4))
                .andExpect(jsonPath("$.streak.lastDay").value(today));
        verify(repo).upsertStreak(USER, new StreakState(3, 4, today));
    }

    @Test void sameCompletionTwiceWritesTheStreakOnce() throws Exception {
        when(repo.completeDay(eq(USER), eq(today), anyString(), anyInt(), anyString()))
                .thenReturn(Optional.of(completed(today)), Optional.empty());
        when(repo.findDay(USER, today)).thenReturn(Optional.of(completed(today)));
        when(repo.findStreak(USER)).thenReturn(Optional.empty());
        var req = auth(post("/api/v1/daily-practice/days/" + today + "/complete")).content(body(ANSWER, "7", "\"good\""));
        mvc.perform(req).andExpect(status().isOk()).andExpect(jsonPath("$.won").value(true));
        mvc.perform(auth(post("/api/v1/daily-practice/days/" + today + "/complete")).content(body(ANSWER, "7", "\"good\"")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.won").value(false))
                .andExpect(jsonPath("$.day.status").value("completed"));
        verify(repo, times(1)).upsertStreak(any(), any());
    }

    @Test void completeWithNoDayIs404AndNoStreakWrite() throws Exception {
        when(repo.completeDay(any(), anyString(), anyString(), anyInt(), anyString())).thenReturn(Optional.empty());
        when(repo.findDay(USER, today)).thenReturn(Optional.empty());
        mvc.perform(auth(post("/api/v1/daily-practice/days/" + today + "/complete")).content(body(ANSWER, "7", "\"f\"")))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Day not found"));
        verify(repo, never()).upsertStreak(any(), any());
    }

    @Test void answerLengthBoundsAreUtf16UnitsAndNotTrimmed() throws Exception {
        String path = "/api/v1/daily-practice/days/" + today + "/complete";
        when(repo.completeDay(any(), anyString(), anyString(), anyInt(), anyString())).thenReturn(Optional.of(completed(today)));
        when(repo.findStreak(USER)).thenReturn(Optional.empty());
        mvc.perform(auth(post(path)).content(body("a".repeat(19), "5", "\"f\""))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid answer"));
        mvc.perform(auth(post(path)).content(body("a".repeat(2001), "5", "\"f\""))).andExpect(status().isBadRequest());
        mvc.perform(auth(post(path)).content(body("a".repeat(20), "5", "\"f\""))).andExpect(status().isOk());
        mvc.perform(auth(post(path)).content(body("a".repeat(2000), "5", "\"f\""))).andExpect(status().isOk());
        // 19 letters + a trailing space is 20 units: accepted as is, Java does not trim.
        mvc.perform(auth(post(path)).content(body("a".repeat(19) + " ", "5", "\"f\""))).andExpect(status().isOk());
        ArgumentCaptor<String> a = ArgumentCaptor.forClass(String.class);
        verify(repo, times(3)).completeDay(any(), anyString(), a.capture(), anyInt(), anyString());
        org.junit.jupiter.api.Assertions.assertEquals("a".repeat(19) + " ", a.getAllValues().get(2));
        mvc.perform(auth(post(path)).content("{\"score\":5,\"feedback\":\"f\"}")).andExpect(status().isBadRequest());
    }

    @Test void scoreMustBeAnIntegerFromOneToTen() throws Exception {
        String path = "/api/v1/daily-practice/days/" + today + "/complete";
        for (String s : new String[]{"0", "11", "5.5", "\"5\"", "null", "-1", "true"}) {
            mvc.perform(auth(post(path)).content(body(ANSWER, s, "\"f\"")))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Invalid score"));
        }
        mvc.perform(auth(post(path)).content("{\"answer\":\"" + ANSWER + "\",\"feedback\":\"f\"}"))
                .andExpect(status().isBadRequest());
        verify(repo, never()).completeDay(any(), any(), any(), anyInt(), any());
    }

    @Test void feedbackMustBePresentAndAtMost600() throws Exception {
        String path = "/api/v1/daily-practice/days/" + today + "/complete";
        when(repo.completeDay(any(), anyString(), anyString(), anyInt(), anyString())).thenReturn(Optional.of(completed(today)));
        when(repo.findStreak(USER)).thenReturn(Optional.empty());
        mvc.perform(auth(post(path)).content(body(ANSWER, "5", "null")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Invalid feedback"));
        mvc.perform(auth(post(path)).content(body(ANSWER, "5", "\"" + "f".repeat(601) + "\""))).andExpect(status().isBadRequest());
        mvc.perform(auth(post(path)).content(body(ANSWER, "5", "\"" + "f".repeat(600) + "\""))).andExpect(status().isOk());
    }

    @Test void errorBodiesNeverEchoUserText() throws Exception {
        String secret = "my-private-answer-text-xyz-";
        String r = mvc.perform(auth(post("/api/v1/daily-practice/days/" + today + "/complete"))
                        .content(body(secret + "x", "99", "\"fb-" + secret + "\"")))
                .andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();
        org.junit.jupiter.api.Assertions.assertFalse(r.contains(secret));
        String r2 = mvc.perform(auth(post("/api/v1/daily-practice/days/" + today + "/complete")).content("{bad " + secret))
                .andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();
        org.junit.jupiter.api.Assertions.assertFalse(r2.contains(secret));
    }

    // ---- auth

    @Test void routesRequireAValidToken() throws Exception {
        String bad = TestTokens.build(TestTokens.SECRET, com.nimbusds.jose.JWSAlgorithm.HS256,
                TestTokens.claims("not-an-object-id", "denotes-web", "denotes-java-api", 60, 0));
        var reqs = List.<java.util.function.Supplier<MockHttpServletRequestBuilder>>of(
                () -> get("/api/v1/daily-practice/days/" + today),
                () -> post("/api/v1/daily-practice/days/" + today + "/open"),
                () -> post("/api/v1/daily-practice/days/" + today + "/complete").contentType("application/json")
                        .content(body(ANSWER, "5", "\"f\"")));
        for (var r : reqs) {
            mvc.perform(r.get()).andExpect(status().isUnauthorized()).andExpect(content().string(""));
            mvc.perform(r.get().header("Authorization", "Bearer " + bad)).andExpect(status().isUnauthorized())
                    .andExpect(content().string(""));
            mvc.perform(r.get().header("Authorization", "Bearer " + TestTokens.none())).andExpect(status().isUnauthorized());
        }
        verifyNoInteractions(repo);
    }
}
