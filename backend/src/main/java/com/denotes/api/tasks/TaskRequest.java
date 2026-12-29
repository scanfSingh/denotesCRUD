package com.denotes.api.tasks;

/**
 * Next sends trimmed text, the assignee id trimmed and lower-cased (absent when blank; the service normalises it
 * again), the deadline as epoch milliseconds (0 for an unparsable date) and, for the completed endpoint, the target
 * {@code completed} value.
 */
public record TaskRequest(String title, String description, Boolean completed, String assignedTo, Long deadlineMs) {}
