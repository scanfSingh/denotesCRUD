package com.denotes.api.privacy;

import static com.denotes.api.privacy.MaskEmail.maskEmail;

import com.denotes.api.common.JsWhitespace;

/**
 * Port of the display-name helpers in lib/privacy/publicUser.ts (clampName, maskEmailsInText, sanitizeStoredName,
 * publicDisplayName). The TypeScript file is the source of truth; shared vectors pin both sides.
 */
public final class PublicNames {

    public static final int MAX_NAME_LENGTH = 100;

    private PublicNames() {}

    public static String clampName(String name) {
        if (name == null) return "";
        String t = JsWhitespace.trim(name);
        if (t.length() > MAX_NAME_LENGTH) t = t.substring(0, MAX_NAME_LENGTH);
        return JsWhitespace.trim(t);
    }

    /** Masks email-shaped spans inside one whitespace-free token (overlapping chains such as "a@b@c" merge). */
    private static String maskToken(String token) {
        int n = token.length();
        StringBuilder out = new StringBuilder();
        int i = 0;
        while (i < n) {
            if (token.charAt(i) == '@') {
                out.append('@');
                i++;
                continue;
            }
            int start = i;
            int end = i;
            while (end < n && token.charAt(end) != '@') end++;
            boolean joined = false;
            while (end + 1 < n && token.charAt(end) == '@' && token.charAt(end + 1) != '@') {
                joined = true;
                end++;
                while (end < n && token.charAt(end) != '@') end++;
            }
            String span = token.substring(start, end);
            out.append(joined ? maskEmail(span) : span);
            i = end;
        }
        return out.toString();
    }

    public static String maskEmailsInText(String s) {
        if (s == null) return "";
        if (s.indexOf('@') == -1) return s;
        StringBuilder out = new StringBuilder();
        int n = s.length();
        int i = 0;
        while (i < n) {
            boolean ws = JsWhitespace.is(s.charAt(i));
            int j = i;
            while (j < n && JsWhitespace.is(s.charAt(j)) == ws) j++;
            String part = s.substring(i, j);
            out.append(!ws && part.indexOf('@') != -1 ? maskToken(part) : part);
            i = j;
        }
        return out.toString();
    }

    public static String sanitizeStoredName(String name) {
        if (name == null) return "";
        String trimmed = clampName(name);
        if (trimmed.isEmpty()) return "";
        return maskEmailsInText(trimmed);
    }

    public static String publicDisplayName(String name, String email) {
        String n = sanitizeStoredName(name);
        if (!n.isEmpty()) return n;
        String masked = maskEmail(email);
        return masked.isEmpty() ? "Unnamed user" : masked;
    }
}
