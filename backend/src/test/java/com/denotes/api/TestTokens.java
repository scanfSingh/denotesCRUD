package com.denotes.api;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.PlainJWT;
import com.nimbusds.jwt.SignedJWT;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

/** Test-only token builder. All secrets here are obvious dummies. */
public final class TestTokens {
    public static final String SECRET = "dummy-test-secret-dummy-test-secret-0000";
    public static final String PREVIOUS_SECRET = "dummy-previous-secret-dummy-previous-0000";
    public static final String USER_ID = "507f1f77bcf86cd799439011";
    public static final String MONGO_PASSWORD = "dummyMongoPassword123";
    public static final String MONGO_URI =
            "mongodb+srv://dummyuser:" + MONGO_PASSWORD + "@cluster.example.invalid/denotes_test?retryWrites=true";

    private TestTokens() {}

    public static String valid() { return build(SECRET, JWSAlgorithm.HS256, claims(USER_ID, "denotes-web", "denotes-java-api", 60, 0)); }

    public static JWTClaimsSet.Builder claims(String sub, String iss, String aud, long expInSeconds, long iatOffset) {
        Instant now = Instant.now();
        JWTClaimsSet.Builder b = new JWTClaimsSet.Builder()
                .issuer(iss).audience(aud).subject(sub)
                .issueTime(Date.from(now.plusSeconds(iatOffset)))
                .expirationTime(Date.from(now.plusSeconds(expInSeconds)))
                .jwtID(UUID.randomUUID().toString());
        return b;
    }

    public static String build(String secret, JWSAlgorithm alg, JWTClaimsSet.Builder claims) {
        try {
            SignedJWT jwt = new SignedJWT(new JWSHeader(alg), claims.build());
            jwt.sign(new MACSigner(secret.getBytes(StandardCharsets.UTF_8)));
            return jwt.serialize();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    public static String none() {
        return new PlainJWT(claims(USER_ID, "denotes-web", "denotes-java-api", 60, 0).build()).serialize();
    }
}
