package com.denotes.api.topiclinks;

import static com.denotes.api.common.Ids.oid;

import com.denotes.api.error.ApiException;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Service;

/** Two separate idempotent writes in the same order as the Next.js action; no transaction. */
@Service
public class TopicLinkService {

    private final TopicLinkRepository repo;

    public TopicLinkService(TopicLinkRepository repo) {
        this.repo = repo;
    }

    public void link(String userId, TopicLinkRequest req) {
        ObjectId caller = oid(userId);
        ObjectId a = oid(req == null ? null : req.topicId());
        ObjectId b = oid(req.linkedTopicId());
        // Compared as ObjectIds, so hex case does not matter.
        if (a.equals(b)) throw new ApiException(400, "A topic cannot be linked to itself");
        boolean ownsA = repo.owns(caller, a);
        boolean ownsB = repo.owns(caller, b);
        if (!ownsA || !ownsB) throw new ApiException(404, "Topic not found");
        repo.addLink(caller, a, b);
        repo.addLink(caller, b, a);
    }

    public void unlink(String userId, String topicId, String linkedTopicId) {
        ObjectId caller = oid(userId);
        ObjectId a = oid(topicId);
        ObjectId b = oid(linkedTopicId);
        repo.removeLink(caller, a, b);
        repo.removeLink(caller, b, a);
    }
}
