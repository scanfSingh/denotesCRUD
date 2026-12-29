package com.denotes.api.tasks;

import static com.denotes.api.common.Ids.oid;
import static com.denotes.api.privacy.PublicNames.publicDisplayName;

import com.denotes.api.common.JsWhitespace;
import com.denotes.api.error.ApiException;
import com.denotes.api.friends.FriendshipLookup;
import com.denotes.api.tasks.TaskWriteResponse.Notify;
import com.denotes.api.tasks.UserNameLookup.UserInfo;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.stereotype.Service;

/**
 * Rule order matches the Next.js actions: title, task lookup, permission (409), friend check (422), write.
 * Next sends trimmed text; values are stored as received. Never logs titles, descriptions, names or emails.
 */
@Service
public class TaskService {

    static final int MAX_FIELD_BYTES = 1024 * 1024;
    static final String NOT_FRIEND = "You can only assign tasks to your friends";
    static final String CREATOR_ONLY = "Only the task creator can change the assignee";
    private final TaskRepository repo;
    private final UserNameLookup users;
    private final FriendshipLookup friends;

    public TaskService(TaskRepository repo, UserNameLookup users, FriendshipLookup friends) {
        this.repo = repo;
        this.users = users;
        this.friends = friends;
    }

    /** The resolved assignee: an id and name only when the friendship exists and the user document exists. */
    private record Assignee(ObjectId id, String name, String email) {}

    public TaskWriteResponse create(String userId, TaskRequest req) {
        String title = requireTitle(req);
        String description = text(req.description());
        ObjectId caller = oid(userId);
        Optional<UserInfo> creator = users.find(caller);
        String createdByName = creator.map(u -> publicDisplayName(u.name(), u.email())).orElse("Unknown");
        Assignee assignee = resolveAssignee(caller, req.assignedTo());
        Date deadline = req.deadlineMs() == null ? null : new Date(req.deadlineMs());

        ObjectId id = repo.insert(caller, title, description, createdByName,
                assignee == null ? null : assignee.id(), assignee == null ? null : assignee.name(), deadline);

        Notify notify = null;
        if (assignee != null && !assignee.id().equals(caller) && hasEmail(assignee)) {
            notify = new Notify(assignee.email(), assignee.name(), createdByName);
        }
        return new TaskWriteResponse(id.toHexString(), notify);
    }

    public List<TaskDto> list(String userId) {
        List<Document> docs = repo.findAll(oid(userId));
        Set<ObjectId> needed = new HashSet<>();
        for (Document d : docs) {
            if (isEmpty(d.get("createdByName")) && d.get("createdBy") instanceof ObjectId c) needed.add(c);
            if (isEmpty(d.get("assignedToName")) && d.get("assignedTo") instanceof ObjectId a) needed.add(a);
        }
        Map<ObjectId, UserInfo> found = users.findAll(needed);
        return docs.stream().map(d -> {
            String createdByName = d.get("createdByName") instanceof String s && !s.isEmpty() ? s : null;
            if (createdByName == null && d.get("createdBy") instanceof ObjectId c) {
                UserInfo u = found.get(c);
                createdByName = u == null ? "Unknown" : publicDisplayName(u.name(), u.email());
            }
            String assignedToName = d.get("assignedToName") instanceof String s && !s.isEmpty() ? s : null;
            if (assignedToName == null && d.get("assignedTo") instanceof ObjectId a) {
                UserInfo u = found.get(a);
                assignedToName = u == null ? null : publicDisplayName(u.name(), u.email());
            }
            return TaskDto.from(d, createdByName, assignedToName);
        }).toList();
    }

    public TaskWriteResponse update(String userId, String id, TaskRequest req) {
        String title = requireTitle(req);
        String description = text(req.description());
        ObjectId caller = oid(userId);
        ObjectId taskId = oid(id);
        Document task = repo.findAccessible(caller, taskId, true).orElseThrow(() -> missOrForbidden(taskId, "update"));
        boolean completed = Boolean.TRUE.equals(req.completed());
        Date deadline = req.deadlineMs() == null ? null : new Date(req.deadlineMs());
        String submitted = normalizeStoredId(req.assignedTo());
        String previous = normalizeStoredId(task.get("assignedTo"));
        boolean unchanged = Objects.toString(submitted, "").equals(Objects.toString(previous, ""));

        if (!isCaller(task.get("userId"), caller) && !isCaller(task.get("createdBy"), caller)) {
            if (!unchanged) throw new ApiException(422, CREATOR_ONLY);
            if (!repo.updateAsAssignee(caller, taskId, title, description, completed, deadline)) throw notFound();
            return new TaskWriteResponse(null, null);
        }

        Assignee assignee = unchanged && submitted != null && !submitted.isEmpty()
                ? keepAssignee(submitted, task.get("assignedToName"))
                : resolveAssignee(caller, req.assignedTo());

        if (!repo.update(caller, taskId, title, description, completed,
                assignee == null ? null : assignee.id(), assignee == null ? null : assignee.name(), deadline)) {
            throw notFound();
        }

        Notify notify = null;
        if (!unchanged && assignee != null && !assignee.id().equals(caller) && hasEmail(assignee)) {
            String fromName = users.find(caller).map(u -> publicDisplayName(u.name(), u.email())).orElse("Someone");
            notify = new Notify(assignee.email(), assignee.name(), fromName);
        }
        return new TaskWriteResponse(null, notify);
    }

    public void setCompleted(String userId, String id, TaskRequest req) {
        if (req == null || req.completed() == null) throw new ApiException(400, "Invalid request body");
        ObjectId caller = oid(userId);
        ObjectId taskId = oid(id);
        repo.findAccessible(caller, taskId, true).orElseThrow(() -> missOrForbidden(taskId, "toggle"));
        if (!repo.setCompleted(caller, taskId, req.completed())) throw notFound();
    }

    public void delete(String userId, String id) {
        ObjectId caller = oid(userId);
        ObjectId taskId = oid(id);
        repo.findAccessible(caller, taskId, false).orElseThrow(() -> missOrForbidden(taskId, "delete"));
        if (!repo.delete(caller, taskId)) throw notFound();
    }

    /** 409 when the task exists but the caller may not act on it, 404 when it does not exist at all. */
    private ApiException missOrForbidden(ObjectId taskId, String action) {
        return repo.exists(taskId)
                ? new ApiException(409, "You don't have permission to " + action + " this task")
                : notFound();
    }

    private Assignee resolveAssignee(ObjectId caller, String raw) {
        String id = raw == null ? "" : JsWhitespace.trim(raw);
        if (id.isEmpty()) return null;
        ObjectId other = oid(id);
        if (!friends.areAcceptedFriends(caller, other)) throw new ApiException(422, NOT_FRIEND);
        // Friendship exists but the user document is missing: silently no assignee (parity with the Mongo path).
        return users.find(other)
                .map(u -> new Assignee(other, publicDisplayName(u.name(), u.email()), u.email()))
                .orElse(null);
    }

    /** An unchanged assignee needs no friendship and survives a missing user document (stored name kept). */
    private Assignee keepAssignee(String id, Object storedName) {
        ObjectId other = oid(id);
        return users.find(other)
                .map(u -> new Assignee(other, publicDisplayName(u.name(), u.email()), u.email()))
                .orElseGet(() -> new Assignee(other, storedName instanceof String s ? s : null, null));
    }

    private static boolean isCaller(Object stored, ObjectId caller) {
        return caller.toHexString().equals(normalizeStoredId(stored));
    }

    /** The stored assignee (ObjectId or string) in the spelling of {@link ObjectId#toHexString()}. */
    private static String normalizeStoredId(Object stored) {
        if (stored == null) return null;
        String id = JsWhitespace.trim(stored.toString());
        return ObjectId.isValid(id) ? id.toLowerCase(Locale.ROOT) : id;
    }

    private static boolean hasEmail(Assignee a) {
        return a.email() != null && !a.email().isEmpty();
    }

    private static boolean isEmpty(Object o) {
        return o == null || (o instanceof String s && s.isEmpty());
    }

    private static String requireTitle(TaskRequest req) {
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
            throw new ApiException(400, "Task is too large");
        }
        return s;
    }

    private static ApiException notFound() {
        return new ApiException(404, "Task not found");
    }
}
