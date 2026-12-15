package com.denotes.api.subjects;

/** Next sends already-normalised values (trimmed title, description "" and default color applied). */
public record SubjectRequest(String title, String description, String color) {}
