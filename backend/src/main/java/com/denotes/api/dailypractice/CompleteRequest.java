package com.denotes.api.dailypractice;

/** Already scored by Next. {@code score} is untyped so 5.5 or "5" can be rejected instead of coerced. */
public record CompleteRequest(String answer, Object score, String feedback) {}
