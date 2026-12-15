package com.denotes.api.notes;

/** Next sends already-trimmed values. transcription is only used on create. */
public record NoteRequest(String title, String content, String summary, String transcription, String topicId) {}
