package com.denotes.api.topics;

import static com.denotes.api.common.Ids.oid;

import com.denotes.api.common.JsWhitespace;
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
    // Same text as lib/topics/parent.ts, which Next matches on.
    static final String SELF_PARENT_ERROR = "A topic cannot be its own parent";
    static final String SUBTREE_PARENT_ERROR = "A topic cannot be moved under one of its subtopics";
    private final TopicRepository repo;

    public TopicService(TopicRepository repo) {
        this.repo = repo;
    }

    public String create(String userId, TopicRequest req) {
        String title = requireTitle(req);
        String description = description(req);
        return repo.insert(oid(userId), title, description, parentId(req.parentTopicId()), nonBlank(req.subjectId()))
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

        ObjectId uid = oid(userId);
        ObjectId tid = oid(id);
        // Same semantics as the Next.js action: non-blank sets (checked only on a move), "" clears,
        // absent or blank leaves alone.
        String parent = parentId(req.parentTopicId());
        if (parent != null) {
            Document current = repo.findById(uid, tid).orElseThrow(TopicService::notFound);
            Object stored = current.get("parentTopicId");
            String storedParent = stored == null ? null : parentId(String.valueOf(stored));
            if (!parent.equals(storedParent)) {
                checkMove(uid, tid, id, parent);
                set.put("parentTopicId", parent);
            }
        } else if ("".equals(req.parentTopicId())) {
            set.put("parentTopicId", null);
        }
        String subject = nonBlank(req.subjectId());
        if (subject != null) {
            set.put("subjectId", subject);
        } else if ("".equals(req.subjectId())) {
            set.put("subjectId", null);
        }

        if (!repo.update(uid, tid, set)) {
            throw notFound();
        }
    }

    /** Rejects a parent that is the topic itself or one of its descendants. */
    private void checkMove(ObjectId userId, ObjectId topicId, String id, String parent) {
        if (parent.equalsIgnoreCase(id)) {
            throw new ApiException(400, SELF_PARENT_ERROR);
        }
        // Only a 24-hex value can name a topic. The root document is only needed by delete.
        if (ObjectId.isValid(parent)
                && subtree(userId, topicId, new Document()).containsKey(new ObjectId(parent))) {
            throw new ApiException(400, SUBTREE_PARENT_ERROR);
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
        String title = req == null || req.title() == null ? "" : JsWhitespace.trim(req.title());
        if (title.isEmpty()) {
            throw new ApiException(400, "Title is required");
        }
        return title;
    }

    private static String description(TopicRequest req) {
        String d = req.description() == null ? "" : JsWhitespace.trim(req.description());
        if (d.getBytes(StandardCharsets.UTF_8).length > MAX_DESCRIPTION_BYTES) {
            throw new ApiException(400, "Description is too large");
        }
        return d;
    }

    /** Trimmed as JavaScript does, lowercased when it is an ObjectId; null when absent or blank. */
    private static String parentId(String raw) {
        if (raw == null) return null;
        String p = JsWhitespace.trim(raw);
        if (p.isEmpty()) return null;
        return ObjectId.isValid(p) ? new ObjectId(p).toHexString() : p;
    }

    private static String nonBlank(String s) {
        if (s == null) return null;
        String t = JsWhitespace.trim(s);
        return t.isEmpty() ? null : t;
    }

    private static ApiException notFound() {
        return new ApiException(404, "Topic not found");
    }
}
