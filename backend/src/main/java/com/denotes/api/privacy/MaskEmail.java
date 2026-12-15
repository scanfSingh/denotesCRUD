package com.denotes.api.privacy;

import com.denotes.api.common.JsWhitespace;
import java.util.Locale;
import java.util.Set;

/**
 * Port of lib/privacy/maskEmail.ts. The TypeScript file is the source of truth; the shared vectors in
 * backend/src/test/resources/vectors/public-names.json pin both sides. Uses JS trim and code-point logic on purpose.
 */
public final class MaskEmail {

    static final Set<String> PUBLIC_EMAIL_DOMAINS = Set.of(
            "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com",
            "ymail.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "zoho.com");

    private MaskEmail() {}

    private static int[] codePoints(String s) {
        return s.codePoints().toArray();
    }

    private static String maskLocal(String rawLocal) {
        int plus = rawLocal.indexOf('+');
        int[] base = codePoints(plus == -1 ? rawLocal : rawLocal.substring(0, plus));
        int fullLength = codePoints(rawLocal).length;
        return fullLength >= 3 && base.length > 0 ? new String(Character.toChars(base[0])) + "***" : "***";
    }

    private static String maskDomain(String domain) {
        if (PUBLIC_EMAIL_DOMAINS.contains(domain)) return domain;
        int dot = domain.indexOf('.');
        String first = dot == -1 ? domain : domain.substring(0, dot);
        String rest = dot == -1 ? "" : domain.substring(dot);
        int[] firstChars = codePoints(first);
        String maskedFirst = firstChars.length > 0 ? new String(Character.toChars(firstChars[0])) + "***" : "***";
        return maskedFirst + rest;
    }

    public static String maskEmail(String email) {
        if (email == null) return "";
        String value = JsWhitespace.trim(email).toLowerCase(Locale.ROOT);
        if (value.isEmpty()) return "";

        int at = value.lastIndexOf('@');
        if (at == -1) return "***";
        String rawLocal = value.substring(0, at);
        String domain = value.substring(at + 1);
        if (rawLocal.isEmpty() || domain.isEmpty() || domain.chars().allMatch(c -> c == '.')) {
            return "***";
        }
        return maskLocal(rawLocal) + "@" + maskDomain(domain);
    }
}
