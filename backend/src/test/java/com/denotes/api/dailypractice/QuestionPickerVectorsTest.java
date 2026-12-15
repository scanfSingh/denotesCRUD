package com.denotes.api.dailypractice;

import static org.junit.jupiter.api.Assertions.*;

import com.denotes.api.common.JsWhitespace;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

class QuestionPickerVectorsTest {

    @Test void templatesAndDefaultRoleMatchNext() {
        assertEquals(Vectors.strings(Vectors.root().get("templates")), QuestionPicker.TEMPLATES);
        assertEquals(Vectors.root().get("defaultRole").asText(), QuestionPicker.DEFAULT_ROLE);
    }

    @Test void vectorFileCoversHashEdges() {
        assertEquals(3, Vectors.root().get("edgeCombos").size());
        assertTrue(Vectors.root().get("picks").size() > 200);
    }

    @Test void everyPickMatchesTheTypeScriptImplementation() {
        int i = 0;
        for (JsonNode p : Vectors.root().get("picks")) {
            var in = new QuestionPicker.PickInput(p.get("userId").asText(), p.get("day").asText(),
                    Vectors.strings(p.get("cvTopics")), Vectors.strings(p.get("topics")),
                    Vectors.textOrNull(p.get("role")));
            QuestionPicker.Pick got = QuestionPicker.pick(in);
            String label = "pick #" + i++ + " " + p.get("name").asText();
            assertEquals(p.get("expected").get("topic").asText(), got.topic(), label + " topic");
            assertEquals(p.get("expected").get("question").asText(), got.question(), label + " question");
        }
    }

    @Test void everyRolePoolMatches() {
        for (JsonNode r : Vectors.root().get("rolePools")) {
            assertEquals(Vectors.strings(r.get("expected")), QuestionPicker.rolePool(Vectors.textOrNull(r.get("role"))),
                    "role " + r.get("role"));
        }
    }

    @Test void jsReplaceExpandsOnlyTheFourPatterns() {
        String t = "Explain {topic} now.";
        assertEquals("Explain a$b now.", QuestionPicker.jsReplaceFirst(t, "a$$b"));
        assertEquals("Explain {topic} now.", QuestionPicker.jsReplaceFirst(t, "$&"));
        assertEquals("Explain Explain  now.", QuestionPicker.jsReplaceFirst(t, "$`"));
        assertEquals("Explain  now. now.", QuestionPicker.jsReplaceFirst(t, "$'"));
        assertEquals("Explain $1$<x>$ now.", QuestionPicker.jsReplaceFirst(t, "$1$<x>$"));
    }

    @Test void jsWhitespaceMatchesJsNotJava() {
        assertTrue(JsWhitespace.is(' '));
        assertTrue(JsWhitespace.is('﻿'));
        assertTrue(JsWhitespace.is(' '));
        assertTrue(JsWhitespace.is('　'));
        assertFalse(JsWhitespace.is('᠎'));
        assertFalse(JsWhitespace.is('\u0085'));
        assertEquals("a b", JsWhitespace.collapse("a 　 b"));
        assertEquals("x", JsWhitespace.trim("﻿ x "));
    }
}
