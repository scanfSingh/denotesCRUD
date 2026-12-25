package com.denotes.api.topics;

import static com.denotes.api.common.Ids.oid;

import com.denotes.api.error.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Service;

@Service
public class TopicService {

    static final int MAX_DESCRIPTION_BYTES = 1024 * 1024;
    static final int MAX_SUBTREE = 10_000;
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

    /**
     * Deletes the topic, every descendant and what depends on them. Same order as the Next.js action:
     * dependents go first so a partial failure leaves the topic in place to be deleted again.
     * Returns {source, cvKey} when the root was CV-generated, and cvKeys for every CV topic removed.
     */
    public Map<String, Object> delete(String userId, String id) {
        ObjectId uid = oid(userId);
        ObjectId tid = oid(id);
        Document root = repo.findById(uid, tid).orElseThrow(TopicService::notFound);
        Map<ObjectId, Document> subtree = subtree(uid, tid, root);
        List<ObjectId> ids = List.copyOf(subtree.keySet());

        repo.pullLinkedTopics(uid, ids);
        repo.deleteNotes(uid, ids);
        repo.pullSharedTopics(uid, ids);
        if (repo.deleteMany(uid, ids) == 0) {
            throw notFound();
        }

        Map<String, Object> out = new LinkedHashMap<>();
        String rootKey = cvKey(root);
        if (rootKey != null) {
            out.put("source", "cv");
            out.put("cvKey", rootKey);
        }
        List<String> keys = subtree.values().stream().map(TopicService::cvKey).filter(Objects::nonNull)
                .distinct().toList();
        if (!keys.isEmpty()) {
            out.put("cvKeys", keys);
        }
        return out;
    }

    /** Breadth-first from the root; already-seen ids are skipped so parent cycles terminate. */
    private Map<ObjectId, Document> subtree(ObjectId userId, ObjectId rootId, Document root) {
        Map<ObjectId, Document> seen = new LinkedHashMap<>();
        seen.put(rootId, root);
        List<ObjectId> frontier = List.of(rootId);
        while (!frontier.isEmpty()) {
            List<ObjectId> next = new ArrayList<>();
            for (Document child : repo.findChildren(userId, frontier)) {
                ObjectId childId = child.getObjectId("_id");
                if (seen.putIfAbsent(childId, child) != null) continue;
                if (seen.size() > MAX_SUBTREE) {
                    throw new IllegalStateException("topic subtree too large");
                }
                next.add(childId);
            }
            frontier = next;
        }
        return seen;
    }

    private static String cvKey(Document d) {
        return "cv".equals(d.get("source")) && d.get("cvKey") instanceof String k && !k.isEmpty() ? k : null;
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

    private static ApiException notFound() {
        return new ApiException(404, "Topic not found");
    }
}
