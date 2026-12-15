package com.denotes.api.subjects;

import static com.denotes.api.common.Ids.oid;

import com.denotes.api.error.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.springframework.stereotype.Service;

/** Next.js sends normalised values; this layer stores them as received and never logs subject fields. */
@Service
public class SubjectService {

    static final int MAX_FIELD_BYTES = 1024 * 1024;
    private final SubjectRepository repo;

    public SubjectService(SubjectRepository repo) {
        this.repo = repo;
    }

    public String create(String userId, SubjectRequest req) {
        String title = requireTitle(req);
        return repo.insert(oid(userId), title, text(req.description(), ""), text(req.color(), SubjectDto.DEFAULT_COLOR))
                .toHexString();
    }

    public List<SubjectDto> list(String userId) {
        return repo.findAll(oid(userId)).stream().map(SubjectDto::from).toList();
    }

    public SubjectDto get(String userId, String id) {
        return repo.findById(oid(userId), oid(id)).map(SubjectDto::from).orElseThrow(SubjectService::notFound);
    }

    public void update(String userId, String id, SubjectRequest req) {
        String title = requireTitle(req);
        if (!repo.update(oid(userId), oid(id), title, text(req.description(), ""),
                text(req.color(), SubjectDto.DEFAULT_COLOR))) {
            throw notFound();
        }
    }

    public void delete(String userId, String id) {
        if (!repo.deleteSubject(oid(userId), id)) {
            throw notFound();
        }
    }

    private static String requireTitle(SubjectRequest req) {
        if (req == null || req.title() == null || req.title().isBlank()) {
            throw new ApiException(400, "Title is required");
        }
        return checkSize(req.title());
    }

    private static String text(String s, String fallback) {
        return checkSize(s == null ? fallback : s);
    }

    private static String checkSize(String s) {
        if (s.getBytes(StandardCharsets.UTF_8).length > MAX_FIELD_BYTES) {
            throw new ApiException(400, "Subject is too large");
        }
        return s;
    }

    private static ApiException notFound() {
        return new ApiException(404, "Subject not found");
    }
}
