package com.denotes.api.privacy;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.function.Function;
import org.junit.jupiter.api.Test;

/** Asserts every vector in public-names.json, generated from the TypeScript functions (Jest asserts the same file). */
class PublicNamesVectorsTest {

    private static final JsonNode ROOT = load();

    private static JsonNode load() {
        try (InputStream in = PublicNamesVectorsTest.class.getResourceAsStream("/vectors/public-names.json")) {
            if (in == null) throw new IllegalStateException("vectors/public-names.json missing");
            return new ObjectMapper().readTree(in);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String text(JsonNode n) {
        return n == null || n.isNull() ? null : n.asText();
    }

    private static void check(String key, Function<String, String> fn) {
        JsonNode arr = ROOT.get(key);
        assertTrue(arr.size() > 10, key + " vectors present");
        int i = 0;
        for (JsonNode v : arr) {
            assertEquals(v.get("out").asText(), fn.apply(text(v.get("in"))), key + " #" + i);
            i++;
        }
    }

    @Test void maskEmailMatchesTypeScript() {
        check("maskEmail", MaskEmail::maskEmail);
    }

    @Test void maskEmailsInTextMatchesTypeScript() {
        check("maskEmailsInText", PublicNames::maskEmailsInText);
    }

    @Test void clampNameMatchesTypeScript() {
        check("clampName", PublicNames::clampName);
    }

    @Test void sanitizeStoredNameMatchesTypeScript() {
        check("sanitizeStoredName", PublicNames::sanitizeStoredName);
    }

    @Test void publicDisplayNameMatchesTypeScript() {
        int i = 0;
        for (JsonNode v : ROOT.get("publicDisplayName")) {
            assertEquals(v.get("out").asText(), PublicNames.publicDisplayName(text(v.get("name")), text(v.get("email"))),
                    "publicDisplayName #" + i);
            i++;
        }
        assertTrue(i > 10);
    }
}
