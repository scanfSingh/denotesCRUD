package com.denotes.api.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/**
 * One line per request: method, route pattern, status, duration, userId, jti.
 * Never logs headers, bodies, raw paths or query strings.
 */
@Component
public class RequestLogFilter extends OncePerRequestFilter {

    public static final String ATTR_USER_ID = "denotes.log.userId";
    public static final String ATTR_JTI = "denotes.log.jti";
    private static final Logger LOG = LoggerFactory.getLogger("com.denotes.api.request");

    // Registered through the security chain only.
    @Override
    protected boolean shouldNotFilterAsyncDispatch() { return true; }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        long start = System.nanoTime();
        try {
            chain.doFilter(req, res);
        } finally {
            long ms = (System.nanoTime() - start) / 1_000_000;
            Object pattern = req.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
            LOG.info("request method={} route={} status={} durationMs={} userId={} jti={}",
                    req.getMethod(),
                    pattern == null ? "unmatched" : pattern,
                    res.getStatus(), ms,
                    safe(req.getAttribute(ATTR_USER_ID), 24),
                    safe(req.getAttribute(ATTR_JTI), 64));
        }
    }

    private static String safe(Object v, int max) {
        if (v == null) return "-";
        String s = v.toString().replaceAll("[^A-Za-z0-9_-]", "");
        return s.isEmpty() ? "-" : s.substring(0, Math.min(s.length(), max));
    }
}
