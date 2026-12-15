package com.denotes.api.dailypractice;

import com.denotes.api.common.JsWhitespace;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Faithful port of lib/dailyPractice/questions.ts. The TypeScript file is the source of truth; the shared vector
 * file backend/src/test/resources/vectors/daily-practice.json pins both sides. Quirks kept on purpose:
 * JS whitespace, UTF-16 slicing and ordering, unsigned hash words and JS String.replace "$" patterns.
 */
final class QuestionPicker {

    static final String DEFAULT_ROLE = "Software Engineer";
    static final String PLACEHOLDER = "{topic}";
    static final int MAX_TITLE_UNITS = 120;

    static final List<String> TEMPLATES = List.of(
            "Explain {topic} as you would to a teammate who is new to it.",
            "What are the most common mistakes people make with {topic}, and how do you avoid them?",
            "Describe a situation where {topic} mattered in a project. What did you do and what was the outcome?",
            "What trade-offs would you weigh when deciding how to use {topic}?",
            "How would you debug a problem related to {topic}? Walk through your steps.",
            "What are the key concepts of {topic} that an interviewer would expect you to know?");

    private static final List<String> GENERAL_POOL =
            List.of("Data structures", "REST APIs", "Databases", "Testing", "System design", "Git");

    /** JS non-unicode {@code \b} is ASCII-word based; spelled as lookarounds so Java semantics cannot differ. */
    private static final String WORD = "[A-Za-z0-9_]";
    private static final String WS = JsWhitespace.REGEX_CLASS;

    private record RolePool(Pattern match, List<String> topics) {}

    private static Pattern ci(String regex) {
        return Pattern.compile(regex, Pattern.CASE_INSENSITIVE); // no UNICODE_CASE: ASCII-only like JS /i without /u
    }

    private static final List<RolePool> ROLE_POOLS = List.of(
            new RolePool(ci("front[" + WS + "-]?end|ui(?!" + WORD + ")|react|web developer"),
                    List.of("JavaScript closures", "React rendering", "CSS layout", "Browser performance",
                            "Accessibility", "State management")),
            new RolePool(ci("back[" + WS + "-]?end|api|server"),
                    List.of("REST API design", "Database indexing", "Caching", "Authentication", "Message queues",
                            "Concurrency")),
            new RolePool(ci("data (scientist|analyst|engineer)|machine learning|ml(?!" + WORD + ")"),
                    List.of("SQL joins", "Data cleaning", "Model evaluation", "Overfitting", "Data pipelines",
                            "Statistics basics")),
            new RolePool(ci("dev[" + WS + "]?ops|sre|site reliability|cloud"),
                    List.of("CI/CD pipelines", "Containers", "Monitoring and alerting", "Infrastructure as code",
                            "Incident response", "Load balancing")));

    record PickInput(String userId, String day, List<String> cvTopics, List<String> topics, String role) {}

    record Pick(String topic, String question) {}

    private QuestionPicker() {}

    static List<String> rolePool(String role) {
        String r = JsWhitespace.trim(role == null ? "" : role);
        if (r.isEmpty()) r = DEFAULT_ROLE;
        for (RolePool p : ROLE_POOLS) {
            if (p.match().matcher(r).find()) return p.topics();
        }
        return GENERAL_POOL;
    }

    /** Collapse JS whitespace, trim, cut at 120 UTF-16 units, drop empties, dedupe, sort by UTF-16 order. */
    static List<String> cleanTitles(List<String> titles) {
        Set<String> seen = new LinkedHashSet<>();
        for (String t : titles) {
            String v = JsWhitespace.trim(JsWhitespace.collapse(t == null ? "" : t));
            if (v.length() > MAX_TITLE_UNITS) v = v.substring(0, MAX_TITLE_UNITS);
            if (!v.isEmpty()) seen.add(v);
        }
        List<String> out = new ArrayList<>(seen);
        out.sort(String::compareTo);
        return out;
    }

    /** Deterministic for (userId, day, pool): same inputs always give the same question. */
    static Pick pick(PickInput in) {
        List<String> pool = cleanTitles(in.cvTopics());
        if (pool.isEmpty()) pool = cleanTitles(in.topics());
        if (pool.isEmpty()) pool = cleanTitles(rolePool(in.role()));
        byte[] hash = sha256(in.userId() + ":" + in.day());
        String topic = pool.get((int) (u32(hash, 0) % pool.size()));
        String template = TEMPLATES.get((int) (u32(hash, 4) % TEMPLATES.size()));
        return new Pick(topic, jsReplaceFirst(template, topic));
    }

    private static byte[] sha256(String s) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Big-endian unsigned 32-bit word as a long ({@code readUInt32BE}). */
    private static long u32(byte[] b, int off) {
        return (((long) (b[off] & 0xFF) << 24) | ((b[off + 1] & 0xFF) << 16) | ((b[off + 2] & 0xFF) << 8)
                | (b[off + 3] & 0xFF)) & 0xFFFFFFFFL;
    }

    /**
     * {@code template.replace("{topic}", replacement)} with a string pattern: the replacement's {@code $$}, {@code $&},
     * {@code $`} and {@code $'} are expanded; everything else ({@code $1}, {@code $<}, a trailing {@code $}) is literal.
     */
    static String jsReplaceFirst(String template, String replacement) {
        int pos = template.indexOf(PLACEHOLDER);
        if (pos < 0) return template;
        String before = template.substring(0, pos);
        String after = template.substring(pos + PLACEHOLDER.length());
        StringBuilder sb = new StringBuilder(before);
        for (int i = 0; i < replacement.length(); i++) {
            char c = replacement.charAt(i);
            if (c == '$' && i + 1 < replacement.length()) {
                char n = replacement.charAt(i + 1);
                switch (n) {
                    case '$' -> { sb.append('$'); i++; continue; }
                    case '&' -> { sb.append(PLACEHOLDER); i++; continue; }
                    case '`' -> { sb.append(before); i++; continue; }
                    case '\'' -> { sb.append(after); i++; continue; }
                    default -> { }
                }
            }
            sb.append(c);
        }
        return sb.append(after).toString();
    }
}
