package com.denotes.api.common;

/**
 * The JavaScript whitespace set used by {@code \s} and {@code String.prototype.trim}: tab, LF, VT, FF, CR, space,
 * NBSP, U+1680, U+2000..U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 and BOM (U+FEFF). Java's {@code \s},
 * {@code trim()} and {@code strip()} differ, so the set is spelled out. U+180E and U+0085 are not whitespace in JS.
 */
public final class JsWhitespace {

    /** Body of a regex character class (no brackets) matching the same set. Escapes are regex-level, not Java-level. */
    public static final String REGEX_CLASS =
            "\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF";

    private JsWhitespace() {}

    public static boolean is(char c) {
        return switch (c) {
            case '\t', '\n', 0x0B, '\f', '\r', ' ', 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF -> true;
            default -> c >= 0x2000 && c <= 0x200A;
        };
    }

    /** {@code s.replace(/\s+/g, " ")}. */
    public static String collapse(String s) {
        StringBuilder sb = new StringBuilder(s.length());
        boolean inRun = false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (is(c)) {
                if (!inRun) sb.append(' ');
                inRun = true;
            } else {
                inRun = false;
                sb.append(c);
            }
        }
        return sb.toString();
    }

    /** {@code s.trim()}. */
    public static String trim(String s) {
        int start = 0;
        int end = s.length();
        while (start < end && is(s.charAt(start))) start++;
        while (end > start && is(s.charAt(end - 1))) end--;
        return s.substring(start, end);
    }
}
