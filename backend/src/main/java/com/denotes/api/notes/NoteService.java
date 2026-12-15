package com.denotes.api.notes;

import static com.denotes.api.common.Ids.oid;

import com.denotes.api.error.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.springframework.stereotype.Service;

/** Next.js sends trimmed values; this layer stores them as received (no re-trim) and never logs note fields. */
@Service
public class NoteService {

    static final int MAX_FIELD_BYTES = 1024 * 1024;
    private final NoteRepository repo;

    public NoteService(NoteRepository repo) {
        this.repo = repo;
    }

    public String create(String userId, NoteRequest req) {
        String title = requireTitle(req);
        return repo.insert(oid(userId), title, text(req.content()), text(req.summary()), text(req.transcription()),
                nonBlank(req.topicId())).toHexString();
    }

    public List<NoteDto> list(String userId) {
        return repo.findAll(oid(userId)).stream().map(NoteDto::from).toList();
    }

    public NoteDto get(String userId, String id) {
        return repo.findById(oid(userId), oid(id)).map(NoteDto::from).orElseThrow(NoteService::notFound);
    }

    public void update(String userId, String id, NoteRequest req) {
        String title = requireTitle(req);
        if (!repo.update(oid(userId), oid(id), title, text(req.content()), text(req.summary()),
                nonBlank(req.topicId()))) {
            throw notFound();
        }
    }

    public void delete(String userId, String id) {
        if (!repo.delete(oid(userId), oid(id))) {
            throw notFound();
        }
    }

    private static String requireTitle(NoteRequest req) {
        if (req == null || req.title() == null || req.title().isBlank()) {
            throw new ApiException(400, "Title is required");
        }
        return checkSize(req.title());
    }

    private static String text(String s) {
        return checkSize(s == null ? "" : s);
    }

    private static String checkSize(String s) {
        if (s.getBytes(StandardCharsets.UTF_8).length > MAX_FIELD_BYTES) {
            throw new ApiException(400, "Note is too large");
        }
        return s;
    }

    private static String nonBlank(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    private static ApiException notFound() {
        return new ApiException(404, "Note not found");
    }
}
