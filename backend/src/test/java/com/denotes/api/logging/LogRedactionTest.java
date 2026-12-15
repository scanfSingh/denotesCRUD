package com.denotes.api.logging;

import static com.denotes.api.TestTokens.*;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.denotes.api.ApiTestBase;
import com.denotes.api.notes.NoteRepository;
import com.denotes.api.topics.TopicRepository;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

class LogRedactionTest extends ApiTestBase {
    @Autowired MockMvc mvc;
    @MockitoBean TopicRepository repo;
    @MockitoBean NoteRepository noteRepo;
    @MockitoBean com.denotes.api.dailypractice.DailyPracticeRepository dailyPracticeRepo;
    @MockitoBean com.denotes.api.tasks.TaskRepository taskRepo;
    @MockitoBean com.denotes.api.tasks.UserNameLookup userNameLookup;
    @MockitoBean com.denotes.api.friends.FriendshipLookup friendshipLookup;
    private final ListAppender<ILoggingEvent> appender = new ListAppender<>();
    private final Logger root = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);

    @BeforeEach void attach() { appender.start(); root.addAppender(appender); }
    @AfterEach void detach() { root.detachAppender(appender); }

    @Test
    void logsRouteUserAndJtiButNoSecrets() throws Exception {
        String token = valid();
        mvc.perform(get("/api/v1/topics/507f1f77bcf86cd799439022?leak=" + MONGO_PASSWORD)
                .header("Authorization", "Bearer " + token));
        mvc.perform(get("/api/v1/topics").header("Authorization", "Bearer " + token.substring(0, token.length() - 3) + "abc"));

        String all = String.join("\n", appender.list.stream().map(e -> e.getFormattedMessage() + " " + e.getKeyValuePairs()
                + " " + e.getMDCPropertyMap() + " " + e.getArgumentArray()).toList());
        List<String> lines = appender.list.stream().map(ILoggingEvent::getFormattedMessage)
                .filter(m -> m.startsWith("request ")).toList();

        assertFalse(lines.isEmpty());
        assertTrue(lines.stream().anyMatch(l -> l.contains("route=/api/v1/topics/{id}") && l.contains("userId=" + USER_ID)));
        for (String forbidden : new String[]{token, token.split("\\.")[2], SECRET, PREVIOUS_SECRET, MONGO_PASSWORD, "Bearer", "leak="}) {
            assertFalse(all.contains(forbidden), "log leaked: " + forbidden.substring(0, Math.min(6, forbidden.length())));
        }
    }

    @Test
    void noteBodyIsNotLogged() throws Exception {
        String secretBody = "super-private-note-body-xyz";
        org.mockito.Mockito.when(noteRepo.insert(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any())).thenReturn(new org.bson.types.ObjectId("507f1f77bcf86cd799439099"));
        String token = valid();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/notes")
                .header("Authorization", "Bearer " + token).contentType("application/json")
                .content("{\"title\":\"" + secretBody + "\",\"content\":\"" + secretBody + "\",\"transcription\":\"" + secretBody + "\"}"));
        String all = String.join("\n", appender.list.stream().map(e -> e.getFormattedMessage() + " " + e.getKeyValuePairs()
                + " " + e.getMDCPropertyMap() + " " + java.util.Arrays.toString(e.getArgumentArray())).toList());
        assertFalse(all.contains(secretBody));
        assertFalse(all.contains(token));
        assertTrue(all.contains("route=/api/v1/notes"));
    }

    @Test
    void dailyPracticeAnswerIsNotLogged() throws Exception {
        String secretAnswer = "super-private-practice-answer-xyz";
        String day = java.time.LocalDate.now(java.time.ZoneOffset.ofHoursMinutes(5, 30)).toString();
        String token = valid();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/daily-practice/days/" + day + "/complete")
                .header("Authorization", "Bearer " + token).contentType("application/json")
                .content("{\"answer\":\"" + secretAnswer + "\",\"score\":5,\"feedback\":\"" + secretAnswer + "\"}"));
        String all = String.join("\n", appender.list.stream().map(e -> e.getFormattedMessage() + " " + e.getKeyValuePairs()
                + " " + e.getMDCPropertyMap() + " " + java.util.Arrays.toString(e.getArgumentArray())).toList());
        assertFalse(all.contains(secretAnswer));
        assertFalse(all.contains(token));
        assertTrue(all.contains("route=/api/v1/daily-practice/days/{day}/complete"));
    }

    @Test
    void taskBodyNamesAndEmailsAreNotLogged() throws Exception {
        String secretBody = "super-private-task-body-xyz";
        String friendEmail = "private.friend@example.com";
        String friendId = "507f1f77bcf86cd799439022";
        org.mockito.Mockito.when(friendshipLookup.areAcceptedFriends(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any()))
                .thenReturn(true);
        org.mockito.Mockito.when(userNameLookup.find(org.mockito.ArgumentMatchers.any()))
                .thenReturn(java.util.Optional.of(new com.denotes.api.tasks.UserNameLookup.UserInfo("Secret Person Name", friendEmail)));
        org.mockito.Mockito.when(taskRepo.insert(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any()))
                .thenReturn(new org.bson.types.ObjectId("507f1f77bcf86cd799439099"));
        String token = valid();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/tasks")
                .header("Authorization", "Bearer " + token).contentType("application/json")
                .content("{\"title\":\"" + secretBody + "\",\"description\":\"" + secretBody + "\",\"assignedTo\":\"" + friendId + "\"}"));
        String all = String.join("\n", appender.list.stream().map(e -> e.getFormattedMessage() + " " + e.getKeyValuePairs()
                + " " + e.getMDCPropertyMap() + " " + java.util.Arrays.toString(e.getArgumentArray())).toList());
        assertFalse(all.contains(secretBody));
        assertFalse(all.contains(friendEmail));
        assertFalse(all.contains("Secret Person Name"));
        assertFalse(all.contains(token));
        assertFalse(all.contains(SECRET));
        assertTrue(all.contains("route=/api/v1/tasks"));
    }
}
