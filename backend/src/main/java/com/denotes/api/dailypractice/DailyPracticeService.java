package com.denotes.api.dailypractice;

import static com.denotes.api.common.Ids.oid;

import com.denotes.api.dailypractice.Streaks.StreakState;
import com.denotes.api.error.ApiException;
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Service;

/**
 * Data work for Daily practice. Next owns the session, AI scoring and limits; this layer only assigns the day,
 * reads it and records an already-scored answer. It never logs answers, feedback or questions.
 */
@Service
public class DailyPracticeService {

    static final int MIN_ANSWER = 20;
    static final int MAX_ANSWER = 2000;
    static final int MAX_FEEDBACK = 600;
    static final long DAY_WINDOW = 2;

    private final DailyPracticeRepository repo;
    private final ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor();

    public DailyPracticeService(DailyPracticeRepository repo) {
        this.repo = repo;
    }

    @PreDestroy
    void shutdown() {
        pool.shutdown();
    }

    /** Idempotent: assigns today's question on first view, otherwise returns the stored day unchanged. */
    public DayResponse open(String userId, String day) {
        ObjectId uid = oid(userId);
        requireDay(day);
        CompletableFuture<Optional<Document>> existingF = async(() -> repo.findDay(uid, day));
        CompletableFuture<Optional<StreakState>> streakF = async(() -> repo.findStreak(uid));
        Optional<Document> existing = join(existingF);
        StreakState streak = join(streakF).orElse(null);
        if (existing.isPresent()) return new DayResponse(DayView.from(existing.get()), streak, null);

        CompletableFuture<List<String>> cvF = async(() -> repo.cvTopicTitles(uid));
        CompletableFuture<List<String>> titlesF = async(() -> repo.topicTitles(uid));
        CompletableFuture<String> roleF = async(() -> repo.latestRole(uid));
        QuestionPicker.Pick pick = QuestionPicker.pick(
                new QuestionPicker.PickInput(userId, day, join(cvF), join(titlesF), join(roleF)));
        Document doc = repo.assignDay(uid, day, pick.topic(), pick.question());
        return new DayResponse(DayView.from(doc), streak, null);
    }

    public DayResponse get(String userId, String day) {
        ObjectId uid = oid(userId);
        requireDay(day);
        Document doc = repo.findDay(uid, day).orElseThrow(DailyPracticeService::notFound);
        return new DayResponse(DayView.from(doc), repo.findStreak(uid).orElse(null), null);
    }

    public DayResponse complete(String userId, String day, CompleteRequest req) {
        ObjectId uid = oid(userId);
        requireDay(day);
        if (req == null || req.answer() == null || req.answer().length() < MIN_ANSWER
                || req.answer().length() > MAX_ANSWER) {
            throw new ApiException(400, "Invalid answer");
        }
        int score = requireScore(req.score());
        if (req.feedback() == null || req.feedback().length() > MAX_FEEDBACK) {
            throw new ApiException(400, "Invalid feedback");
        }

        Optional<Document> won = repo.completeDay(uid, day, req.answer(), score, req.feedback());
        if (won.isPresent()) {
            // Only the call that wins the assigned -> completed transition touches the streak.
            StreakState next = Streaks.next(repo.findStreak(uid).orElse(null), day);
            repo.upsertStreak(uid, next);
            return new DayResponse(DayView.from(won.get()), next, true);
        }
        Document current = repo.findDay(uid, day).orElseThrow(DailyPracticeService::notFound);
        return new DayResponse(DayView.from(current), repo.findStreak(uid).orElse(null), false);
    }

    private static void requireDay(String day) {
        if (!IstDays.isDayKey(day) || !IstDays.within(day, Instant.now(), DAY_WINDOW)) {
            throw new ApiException(400, "Invalid day");
        }
    }

    private static int requireScore(Object score) {
        if (score instanceof Integer || score instanceof Long) {
            long v = ((Number) score).longValue();
            if (v >= 1 && v <= 10) return (int) v;
        }
        throw new ApiException(400, "Invalid score");
    }

    private static ApiException notFound() {
        return new ApiException(404, "Day not found");
    }

    private <T> CompletableFuture<T> async(Supplier<T> s) {
        return CompletableFuture.supplyAsync(s, pool);
    }

    /** Waits for a read; a failure of any read fails the request (Next then falls back to Mongo). */
    private static <T> T join(CompletableFuture<T> f) {
        try {
            return f.join();
        } catch (CompletionException e) {
            if (e.getCause() instanceof RuntimeException re) throw re;
            throw e;
        }
    }
}
