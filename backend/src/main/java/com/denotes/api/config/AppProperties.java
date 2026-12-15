package com.denotes.api.config;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import java.nio.charset.StandardCharsets;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** Env-bound configuration. Fails startup when required values are missing or weak. No secret defaults. */
@Validated
@ConfigurationProperties(prefix = "app")
public class AppProperties {

    static final int MIN_SECRET_BYTES = 32;

    @NotBlank(message = "MONGODB_URI is required")
    private String mongodbUri;

    private String javaApiSecret;

    private String javaApiSecretPrevious;

    @NotBlank
    private String audience = "denotes-java-api";

    @NotBlank
    private String issuer = "denotes-web";

    @AssertTrue(message = "JAVA_API_SECRET must be at least 32 bytes")
    public boolean isSecretLongEnough() {
        return bytes(javaApiSecret) >= MIN_SECRET_BYTES;
    }

    @AssertTrue(message = "JAVA_API_SECRET_PREVIOUS, when set, must be at least 32 bytes")
    public boolean isPreviousSecretLongEnough() {
        return javaApiSecretPrevious == null || javaApiSecretPrevious.isEmpty()
                || bytes(javaApiSecretPrevious) >= MIN_SECRET_BYTES;
    }

    private static int bytes(String s) {
        return s == null ? 0 : s.getBytes(StandardCharsets.UTF_8).length;
    }

    public String getMongodbUri() { return mongodbUri; }
    public void setMongodbUri(String v) { this.mongodbUri = v; }
    public String getJavaApiSecret() { return javaApiSecret; }
    public void setJavaApiSecret(String v) { this.javaApiSecret = v; }
    public String getJavaApiSecretPrevious() { return javaApiSecretPrevious; }
    public void setJavaApiSecretPrevious(String v) { this.javaApiSecretPrevious = v; }
    public String getAudience() { return audience; }
    public void setAudience(String v) { this.audience = v; }
    public String getIssuer() { return issuer; }
    public void setIssuer(String v) { this.issuer = v; }

    /** Never includes the URI or secrets. */
    @Override
    public String toString() {
        return "AppProperties[audience=" + audience + ", issuer=" + issuer + "]";
    }
}
