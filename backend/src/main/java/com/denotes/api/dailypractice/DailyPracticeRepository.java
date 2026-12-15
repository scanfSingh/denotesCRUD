package com.denotes.api.dailypractice;

import com.denotes.api.dailypractice.Streaks.StreakState;
import java.util.List;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;

/** Every method is scoped by the user id. {@code topics} and {@code interviewSessions} are read-only here. */
public interface DailyPracticeRepository {

    Optional<Document> findDay(ObjectId userId, String day);

    /** Upsert with $setOnInsert; an existing day is returned unchanged (also after a duplicate-key race). */
    Document assignDay(ObjectId userId, String day, String topic, String question);

    Optional<StreakState> findStreak(ObjectId userId);

    /** Atomic assigned -> completed. Present only for the call that wins the transition. */
    Optional<Document> completeDay(ObjectId userId, String day, String answer, int score, String feedback);

    void upsertStreak(ObjectId userId, StreakState streak);

    /** CV topic titles (CV order, only topics with a non-empty cvKey). */
    List<String> cvTopicTitles(ObjectId userId);

    /** All of the user's topic titles; a missing title is "". */
    List<String> topicTitles(ObjectId userId);

    /** Role of the user's latest interview session, or null. */
    String latestRole(ObjectId userId);
}
