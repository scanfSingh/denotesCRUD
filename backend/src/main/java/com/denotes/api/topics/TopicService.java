package com.denotes.api.topics;

import com.denotes.api.error.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Service;

@Service
public class TopicService {

    static final int MAX_DESCRIPTION_BYTES = 1024 * 1024;
    private final TopicRepository repo;

    public TopicService(TopicRepository repo) {
        this.repo = repo;
    }

    public String create(String userId, TopicRequest req) {
        String title = requireTitle(req);
        String description = description(req);
        return repo.insert(oid(userId), title, description, nonBlank(req.parentTopicId()), nonBlank(req.subjectId()))
                .toHexString();
    }

    public List<TopicDto> list(String userId) {
        return repo.findAll(oid(userId)).stream().map(TopicDto::from).toList();
    }

    public TopicDto get(String userId, String id) {
        return repo.findById(oid(userId), oid(id)).map(TopicDto::from).orElseThrow(TopicService::notFound);
    }

    public void update(String userId, String id, TopicRequest req) {
        String title = requireTitle(req);
        Map<String, Object> set = new LinkedHashMap<>();
        set.put("title", title);
        set.put("description", description(req));
        set.put("updatedAt", new java.util.Date());

        // Same semantics as the Next.js action: non-blank (and not self) sets, "" clears, absent leaves alone.
        String parent = req.parentTopicId();
        if (parent != null && !parent.isBlank() && !parent.equals(id)) {
            set.put("parentTopicId", parent.trim());
        } else if ("".equals(parent)) {
            set.put("parentTopicId", null);
        }
        String subject = req.subjectId();
        if (subject != null && !subject.isBlank()) {
            set.put("subjectId", subject.trim());
        } else if ("".equals(subject)) {
            set.put("subjectId", null);
        }

        if (!repo.update(oid(userId), oid(id), set)) {
            throw notFound();
        }
    }

    /** Cascade then delete. Returns {source, cvKey} of the removed topic when it was CV-generated. */
    public Map<String, String> delete(String userId, String id) {
        ObjectId uid = oid(userId);
        ObjectId tid = oid(id);
        Optional<Document> existing = repo.findById(uid, tid);
        repo.pullLinkedTopic(uid, tid);
        repo.unsetParentReferences(uid, tid);
        if (!repo.delete(uid, tid)) {
            throw notFound();
        }
        Map<String, String> out = new LinkedHashMap<>();
        existing.ifPresent(d -> {
            if ("cv".equals(d.get("source")) && d.get("cvKey") instanceof String k && !k.isEmpty()) {
                out.put("source", "cv");
                out.put("cvKey", k);
            }
        });
        return out;
    }

    private static String requireTitle(TopicRequest req) {
        if (req == null || req.title() == null || req.title().isBlank()) {
            throw new ApiException(400, "Title is required");
        }
        return req.title().trim();
    }

    private static String description(TopicRequest req) {
        String d = req.description() == null ? "" : req.description().trim();
        if (d.getBytes(StandardCharsets.UTF_8).length > MAX_DESCRIPTION_BYTES) {
            throw new ApiException(400, "Description is too large");
        }
        return d;
    }

    private static String nonBlank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static ObjectId oid(String s) {
        if (s == null || !ObjectId.isValid(s)) {
            throw new ApiException(400, "Invalid id");
        }
        return new ObjectId(s);
    }

    private static ApiException notFound() {
        return new ApiException(404, "Topic not found");
    }
}
