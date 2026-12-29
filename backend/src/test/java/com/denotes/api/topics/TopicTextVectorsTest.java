package com.denotes.api.topics;

import static com.denotes.api.TestTokens.USER_ID;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.denotes.api.error.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/** Runs every vector in topic-text.json through TopicService (Jest runs the same file against lib/topics/fields.ts). */
class TopicTextVectorsTest {

    private static final JsonNode ROOT = load();

    private static JsonNode load() {
        try (InputStream in = TopicTextVectorsTest.class.getResourceAsStream("/vectors/topic-text.json")) {
            if (in == null) throw new IllegalStateException("vectors/topic-text.json missing");
            return new ObjectMapper().readTree(in);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private record Stored(String title, String description, String subjectId) {}

    private static Stored create(String title, String description, String subjectId) {
        TopicRepository repo = mock(TopicRepository.class);
        when(repo.insert(any(), any(), any(), any(), any())).thenReturn(new ObjectId());
        new TopicService(repo).create(USER_ID, new TopicRequest(title, description, null, subjectId));
        ArgumentCaptor<String> t = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> d = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> s = ArgumentCaptor.forClass(String.class);
        verify(repo).insert(any(), t.capture(), d.capture(), any(), s.capture());
        return new Stored(t.getValue(), d.getValue(), s.getValue());
    }

    private static JsonNode vectors(String key) {
        JsonNode arr = ROOT.get(key);
        assertTrue(arr.size() > 10, key + " vectors present");
        return arr;
    }

    @Test void titleMatchesTypeScript() {
        for (JsonNode v : vectors("title")) {
            String in = v.get("in").asText();
            String out = v.get("out").asText();
            String name = v.get("name").asText();
            if (out.isEmpty()) {
                ApiException e = assertThrows(ApiException.class, () -> create(in, "", null), name);
                assertEquals("Title is required", e.getMessage(), name);
            } else {
                assertEquals(out, create(in, "", null).title(), name);
            }
        }
    }

    @Test void descriptionMatchesTypeScript() {
        for (JsonNode v : vectors("description")) {
            assertEquals(v.get("out").asText(), create("t", v.get("in").asText(), null).description(),
                    v.get("name").asText());
        }
    }

    @Test void subjectIdMatchesTypeScript() {
        for (JsonNode v : vectors("subjectId")) {
            String stored = create("t", "", v.get("in").asText()).subjectId();
            assertEquals(v.get("out").asText(), stored == null ? "" : stored, v.get("name").asText());
        }
    }
}
