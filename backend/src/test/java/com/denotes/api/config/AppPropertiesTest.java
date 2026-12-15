package com.denotes.api.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.denotes.api.TestTokens;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;

class AppPropertiesTest {
    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    private AppProperties valid() {
        AppProperties p = new AppProperties();
        p.setMongodbUri(TestTokens.MONGO_URI);
        p.setJavaApiSecret(TestTokens.SECRET);
        return p;
    }

    @Test void validPasses() { assertTrue(validator.validate(valid()).isEmpty()); }

    @Test void missingUriFails() {
        AppProperties p = valid();
        p.setMongodbUri("");
        assertEquals(1, validator.validate(p).size());
    }

    @Test void missingOrShortSecretFails() {
        AppProperties p = valid();
        p.setJavaApiSecret(null);
        assertFalse(validator.validate(p).isEmpty());
        p.setJavaApiSecret("short");
        assertFalse(validator.validate(p).isEmpty());
    }

    @Test void shortPreviousSecretFailsButEmptyIsFine() {
        AppProperties p = valid();
        p.setJavaApiSecretPrevious("");
        assertTrue(validator.validate(p).isEmpty());
        p.setJavaApiSecretPrevious("short");
        assertFalse(validator.validate(p).isEmpty());
    }

    @Test void noSecretDefaults() {
        AppProperties p = new AppProperties();
        assertEquals(null, p.getJavaApiSecret());
        assertEquals(null, p.getMongodbUri());
    }

    @Test void toStringHasNoSecrets() {
        String s = valid().toString();
        assertFalse(s.contains(TestTokens.SECRET));
        assertFalse(s.contains(TestTokens.MONGO_PASSWORD));
    }
}
