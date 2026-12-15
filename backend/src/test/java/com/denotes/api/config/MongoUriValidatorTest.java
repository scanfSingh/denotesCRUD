package com.denotes.api.config;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class MongoUriValidatorTest {
    private static final String BASE = "mongodb+srv://u:dummyPw@cluster.example.invalid/db";

    @Test void validSrvAccepted() {
        assertEquals("db", MongoUriValidator.validate(BASE + "?retryWrites=true").getDatabase());
    }

    @ParameterizedTest
    @ValueSource(strings = {"tlsAllowInvalidCertificates=true", "tlsAllowInvalidHostnames=true", "tlsInsecure=true",
            "tls=false", "ssl=false", "TLS=FALSE"})
    void insecureOptionsRejected(String opt) {
        assertThrows(IllegalArgumentException.class, () -> MongoUriValidator.validate(BASE + "?retryWrites=true&" + opt));
    }

    @Test void missingDatabaseRejected() {
        assertThrows(IllegalArgumentException.class,
                () -> MongoUriValidator.validate("mongodb+srv://u:p@cluster.example.invalid/?retryWrites=true"));
    }

    @Test void blankAndBadSchemeRejected() {
        assertThrows(IllegalArgumentException.class, () -> MongoUriValidator.validate(""));
        assertThrows(IllegalArgumentException.class, () -> MongoUriValidator.validate("http://x/db"));
    }

    @Test void plainUriNeedsTlsUnlessLocal() {
        assertThrows(IllegalArgumentException.class, () -> MongoUriValidator.validate("mongodb://u:p@db.example.invalid:27017/db"));
        assertDoesNotThrow(() -> MongoUriValidator.validate("mongodb://u:p@db.example.invalid:27017/db?tls=true"));
        assertDoesNotThrow(() -> MongoUriValidator.validate("mongodb://localhost:27017/db"));
    }

    @Test void errorMessagesNeverEchoThePassword() {
        var e = assertThrows(IllegalArgumentException.class, () -> MongoUriValidator.validate(BASE + "?tls=false"));
        assertFalse(e.getMessage().contains("dummyPw"));
    }
}
