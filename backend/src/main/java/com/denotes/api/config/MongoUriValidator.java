package com.denotes.api.config;

import com.mongodb.ConnectionString;
import java.util.Locale;
import java.util.Set;

/** Rejects connection strings that weaken TLS or have no default database. Messages never echo the URI. */
public final class MongoUriValidator {

    private static final Set<String> INSECURE_FLAGS = Set.of(
            "tlsallowinvalidcertificates", "tlsallowinvalidhostnames", "tlsinsecure",
            "sslinvalidhostnameallowed", "sslallowinvalidcertificates");
    private static final Set<String> LOCAL_HOSTS = Set.of("localhost", "127.0.0.1", "[::1]");

    private MongoUriValidator() {}

    public static ConnectionString validate(String uri) {
        if (uri == null || uri.isBlank()) {
            throw new IllegalArgumentException("MONGODB_URI is required");
        }
        boolean srv = uri.startsWith("mongodb+srv://");
        if (!srv && !uri.startsWith("mongodb://")) {
            throw new IllegalArgumentException("MONGODB_URI must start with mongodb:// or mongodb+srv://");
        }
        int q = uri.indexOf('?');
        if (q >= 0) {
            for (String pair : uri.substring(q + 1).split("&")) {
                String[] kv = pair.split("=", 2);
                String key = kv[0].toLowerCase(Locale.ROOT);
                String value = kv.length > 1 ? kv[1].toLowerCase(Locale.ROOT) : "";
                if (INSECURE_FLAGS.contains(key)) {
                    throw new IllegalArgumentException("MONGODB_URI uses a TLS-weakening option: " + key);
                }
                if ((key.equals("tls") || key.equals("ssl")) && value.equals("false")) {
                    throw new IllegalArgumentException("MONGODB_URI must not disable TLS");
                }
            }
        }
        ConnectionString cs;
        try {
            cs = new ConnectionString(uri);
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("MONGODB_URI is not a valid MongoDB connection string");
        }
        if (cs.getDatabase() == null || cs.getDatabase().isBlank()) {
            throw new IllegalArgumentException("MONGODB_URI must include a default database name");
        }
        if (!srv && !Boolean.TRUE.equals(cs.getSslEnabled())) {
            boolean allLocal = cs.getHosts().stream()
                    .allMatch(h -> LOCAL_HOSTS.contains(h.split(":(?=\\d+$)")[0].toLowerCase(Locale.ROOT)));
            if (!allLocal) {
                throw new IllegalArgumentException("MONGODB_URI must enable TLS (tls=true) for non-local hosts");
            }
        }
        return cs;
    }
}
