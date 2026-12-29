package com.denotes.api.tasks;

import static com.denotes.api.TestTokens.USER_ID;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.denotes.api.ApiTestBase;
import com.denotes.api.TestTokens;
import com.denotes.api.friends.FriendshipLookup;
import com.denotes.api.tasks.UserNameLookup.UserInfo;
import com.nimbusds.jose.JWSAlgorithm;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class TaskControllerTest extends ApiTestBase {
    static final String TID = "507f1f77bcf86cd799439099";
    static final String FRIEND = "507f1f77bcf86cd799439022";
    final ObjectId user = new ObjectId(USER_ID), task = new ObjectId(TID), friend = new ObjectId(FRIEND);
    @Autowired MockMvc mvc;
    @MockitoBean TaskRepository repo;
    @MockitoBean UserNameLookup users;
    @MockitoBean FriendshipLookup friends;

    @BeforeEach void reset() { clearInvocations(repo, users, friends); }

    private MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder b) {
        return b.header("Authorization", "Bearer " + TestTokens.valid()).contentType(MediaType.APPLICATION_JSON);
    }

    private Document taskDoc() {
        return new Document("_id", task).append("title", "T").append("userId", user).append("createdBy", user);
    }

    // ---- create ----

    @Test void createWithoutAssigneeStoresCreatorNameAndNoNotify() throws Exception {
        when(users.find(user)).thenReturn(Optional.of(new UserInfo("Me", "me@x.com")));
        when(repo.insert(any(), any(), any(), any(), any(), any(), any())).thenReturn(task);
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\" T \",\"description\":\"\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(TID))
                .andExpect(jsonPath("$.notify").doesNotExist());
        verify(repo).insert(user, " T ", "", "Me", null, null, null);
        verifyNoInteractions(friends);
    }

    @Test void createMissingCreatorDocumentUsesUnknown() throws Exception {
        when(users.find(user)).thenReturn(Optional.empty());
        when(repo.insert(any(), any(), any(), any(), any(), any(), any())).thenReturn(task);
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\"T\"}")).andExpect(status().isCreated());
        verify(repo).insert(user, "T", "", "Unknown", null, null, null);
    }

    @Test void createWithFriendAssigneeReturnsNotifyAndDeadline() throws Exception {
        when(users.find(user)).thenReturn(Optional.of(new UserInfo("Me", null)));
        when(users.find(friend)).thenReturn(Optional.of(new UserInfo(null, "pal@gmail.com")));
        when(friends.areAcceptedFriends(user, friend)).thenReturn(true);
        when(repo.insert(any(), any(), any(), any(), any(), any(), any())).thenReturn(task);
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\"T\",\"assignedTo\":\"" + FRIEND + "\",\"deadlineMs\":0}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.notify.to").value("pal@gmail.com"))
                .andExpect(jsonPath("$.notify.toName").value("p***@gmail.com"))
                .andExpect(jsonPath("$.notify.fromName").value("Me"));
        verify(repo).insert(user, "T", "", "Me", friend, "p***@gmail.com", new Date(0));
    }

    @Test void createAssigneeWithoutEmailHasNoNotify() throws Exception {
        when(users.find(user)).thenReturn(Optional.of(new UserInfo("Me", null)));
        when(users.find(friend)).thenReturn(Optional.of(new UserInfo("Pal", null)));
        when(friends.areAcceptedFriends(user, friend)).thenReturn(true);
        when(repo.insert(any(), any(), any(), any(), any(), any(), any())).thenReturn(task);
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\"T\",\"assignedTo\":\"" + FRIEND + "\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.notify").doesNotExist());
    }

    @Test void createAssigningToSelfNeedsFriendshipAndNeverNotifies() throws Exception {
        when(friends.areAcceptedFriends(user, user)).thenReturn(false);
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\"T\",\"assignedTo\":\"" + USER_ID + "\"}"))
                .andExpect(status().isUnprocessableEntity());
        when(friends.areAcceptedFriends(user, user)).thenReturn(true);
        when(users.find(user)).thenReturn(Optional.of(new UserInfo("Me", "me@gmail.com")));
        when(repo.insert(any(), any(), any(), any(), any(), any(), any())).thenReturn(task);
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\"T\",\"assignedTo\":\"" + USER_ID + "\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.notify").doesNotExist());
    }

    @Test void createFriendMissingUserDocumentSilentlyUnassigns() throws Exception {
        when(users.find(user)).thenReturn(Optional.empty());
        when(users.find(friend)).thenReturn(Optional.empty());
        when(friends.areAcceptedFriends(user, friend)).thenReturn(true);
        when(repo.insert(any(), any(), any(), any(), any(), any(), any())).thenReturn(task);
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\"T\",\"assignedTo\":\"" + FRIEND + "\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.notify").doesNotExist());
        verify(repo).insert(user, "T", "", "Unknown", null, null, null);
    }

    @Test void createNonFriendIs422AndTitleErrorWinsOverFriendError() throws Exception {
        when(friends.areAcceptedFriends(any(), any())).thenReturn(false);
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\"T\",\"assignedTo\":\"" + FRIEND + "\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.error").value("You can only assign tasks to your friends"));
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\" \",\"assignedTo\":\"" + FRIEND + "\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Title is required"));
        verify(repo, never()).insert(any(), any(), any(), any(), any(), any(), any());
    }

    @Test void createInvalidAssigneeIdIs400() throws Exception {
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\"T\",\"assignedTo\":\"nope\"}"))
                .andExpect(status().isBadRequest());
        verify(repo, never()).insert(any(), any(), any(), any(), any(), any(), any());
    }

    @Test void oversized400() throws Exception {
        String big = "a".repeat(1024 * 1024 + 1);
        mvc.perform(auth(post("/api/v1/tasks")).content("{\"title\":\"t\",\"description\":\"" + big + "\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Task is too large"));
    }

    // ---- list ----

    @Test void listBackfillsNamesWithOneBatchedLookupAndDefaultsCreatedBy() throws Exception {
        ObjectId creator = new ObjectId("507f1f77bcf86cd799439033");
        Document full = new Document("_id", task).append("title", "A").append("description", "d").append("completed", true)
                .append("userId", user).append("createdBy", user).append("createdByName", "Me")
                .append("assignedTo", friend).append("assignedToName", "Pal")
                .append("deadline", new Date(0)).append("createdAt", new Date(1700000000000L))
                .append("updatedAt", new Date(1700000000000L));
        Document legacy = new Document("_id", new ObjectId("507f1f77bcf86cd799439098")).append("title", "B")
                .append("completed", false).append("userId", user);
        Document backfill = new Document("_id", new ObjectId("507f1f77bcf86cd799439097")).append("title", "C")
                .append("completed", false).append("userId", user).append("createdBy", creator).append("assignedTo", friend);
        when(repo.findAll(user)).thenReturn(List.of(full, legacy, backfill));
        when(users.findAll(any())).thenReturn(Map.of(creator, new UserInfo("Zed", null)));
        mvc.perform(auth(get("/api/v1/tasks")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]._id").value(TID))
                .andExpect(jsonPath("$[0].deadline").value("1970-01-01T00:00:00Z"))
                .andExpect(jsonPath("$[0].assignedTo").value(FRIEND))
                .andExpect(jsonPath("$[0].userId").doesNotExist())
                .andExpect(jsonPath("$[1].createdBy").value(USER_ID))
                .andExpect(jsonPath("$[1].createdByName").doesNotExist())
                .andExpect(jsonPath("$[1].description").doesNotExist())
                .andExpect(jsonPath("$[1].assignedTo").doesNotExist())
                .andExpect(jsonPath("$[2].createdByName").value("Zed"))
                .andExpect(jsonPath("$[2].assignedToName").doesNotExist());
        verify(users, times(1)).findAll(any());
        verify(users, never()).find(any());
    }

    @Test void listMissingCreatorDocumentBackfillsUnknown() throws Exception {
        ObjectId creator = new ObjectId("507f1f77bcf86cd799439033");
        Document d = new Document("_id", task).append("title", "A").append("userId", user).append("createdBy", creator);
        when(repo.findAll(user)).thenReturn(List.of(d));
        when(users.findAll(any())).thenReturn(Map.of());
        mvc.perform(auth(get("/api/v1/tasks"))).andExpect(jsonPath("$[0].createdByName").value("Unknown"));
    }

    // ---- update ----

    @Test void updateMissingTaskIs404ForeignTaskIs409() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.empty());
        when(repo.exists(task)).thenReturn(false);
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\"}"))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.error").value("Task not found"));
        when(repo.exists(task)).thenReturn(true);
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\"}"))
                .andExpect(status().isConflict());
        verify(repo, never()).update(any(), any(), any(), any(), anyBoolean(), any(), any(), any());
    }

    @Test void updateProbeRunsOnlyAfterScopedMiss() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(taskDoc()));
        when(repo.update(any(), any(), any(), any(), anyBoolean(), any(), any(), any())).thenReturn(true);
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\"}"))
                .andExpect(status().isOk()).andExpect(content().json("{}", true));
        verify(repo, never()).exists(any());
    }

    @Test void updateWithoutCompletedResetsToFalseAndClearsAssigneeAndDeadline() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(taskDoc()));
        when(repo.update(any(), any(), any(), any(), anyBoolean(), any(), any(), any())).thenReturn(true);
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\",\"description\":\"d\"}"))
                .andExpect(status().isOk());
        verify(repo).update(user, task, "t", "d", false, null, null, null);
    }

    @Test void updateTitleErrorWinsAndNothingIsLookedUp() throws Exception {
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"\"}")).andExpect(status().isBadRequest());
        verifyNoInteractions(repo);
    }

    @Test void updateNewAssigneeNotifiesWithUpdaterNameOrSomeone() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(taskDoc()));
        when(friends.areAcceptedFriends(user, friend)).thenReturn(true);
        when(users.find(friend)).thenReturn(Optional.of(new UserInfo("Pal", "pal@x.org")));
        when(users.find(user)).thenReturn(Optional.empty());
        when(repo.update(any(), any(), any(), any(), anyBoolean(), any(), any(), any())).thenReturn(true);
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\",\"completed\":true,\"assignedTo\":\"" + FRIEND + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.notify.to").value("pal@x.org"))
                .andExpect(jsonPath("$.notify.toName").value("Pal"))
                .andExpect(jsonPath("$.notify.fromName").value("Someone"))
                .andExpect(jsonPath("$.id").doesNotExist());
        verify(repo).update(user, task, "t", "", true, friend, "Pal", null);
        when(users.find(user)).thenReturn(Optional.of(new UserInfo("Me", null)));
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\",\"assignedTo\":\"" + FRIEND + "\"}"))
                .andExpect(jsonPath("$.notify.fromName").value("Me"));
    }

    @Test void updateSameAssigneeOrSelfDoesNotNotify() throws Exception {
        Document already = taskDoc().append("assignedTo", friend);
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(already));
        when(friends.areAcceptedFriends(user, friend)).thenReturn(true);
        when(users.find(friend)).thenReturn(Optional.of(new UserInfo("Pal", "pal@x.org")));
        when(repo.update(any(), any(), any(), any(), anyBoolean(), any(), any(), any())).thenReturn(true);
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\",\"assignedTo\":\"" + FRIEND + "\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notify").doesNotExist());
        when(friends.areAcceptedFriends(user, user)).thenReturn(true);
        when(users.find(user)).thenReturn(Optional.of(new UserInfo("Me", "me@x.org")));
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\",\"assignedTo\":\"" + USER_ID + "\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notify").doesNotExist());
    }

    @Test void updateNonFriendIs422AndNothingWritten() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(taskDoc()));
        when(friends.areAcceptedFriends(user, friend)).thenReturn(false);
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\",\"assignedTo\":\"" + FRIEND + "\"}"))
                .andExpect(status().isUnprocessableEntity());
        verify(repo, never()).update(any(), any(), any(), any(), anyBoolean(), any(), any(), any());
    }

    @Test void updateLostRaceIs404() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(taskDoc()));
        when(repo.update(any(), any(), any(), any(), anyBoolean(), any(), any(), any())).thenReturn(false);
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\"}")).andExpect(status().isNotFound());
    }

    // ---- assignee who did not create the task ----

    final ObjectId boss = new ObjectId("507f1f77bcf86cd799439033");
    static final String CREATOR_ONLY = "Only the task creator can change the assignee";

    private Document assignedToMe() {
        return new Document("_id", task).append("title", "T").append("userId", boss).append("createdBy", boss)
                .append("assignedTo", user).append("assignedToName", "Me");
    }

    @Test void assigneeSavesContentWithoutFriendCheckOrNotify() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(assignedToMe()));
        when(repo.updateAsAssignee(any(), any(), any(), any(), anyBoolean(), any())).thenReturn(true);
        for (String sent : List.of(USER_ID, USER_ID.toUpperCase())) {
            mvc.perform(auth(put("/api/v1/tasks/" + TID))
                            .content("{\"title\":\"t\",\"description\":\"d\",\"completed\":true,\"deadlineMs\":5,\"assignedTo\":\"" + sent + "\"}"))
                    .andExpect(status().isOk()).andExpect(content().json("{}", true));
        }
        verify(repo, times(2)).updateAsAssignee(user, task, "t", "d", true, new Date(5));
        verify(repo, never()).update(any(), any(), any(), any(), anyBoolean(), any(), any(), any());
        verifyNoInteractions(friends);
    }

    @Test void assigneeCannotReassignOrUnassign() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(assignedToMe()));
        when(friends.areAcceptedFriends(any(), any())).thenReturn(true);
        for (String sent : List.of(FRIEND, boss.toHexString(), "", "nope")) {
            mvc.perform(auth(put("/api/v1/tasks/" + TID)).content(body(sent)))
                    .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.error").value(CREATOR_ONLY));
        }
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content("{\"title\":\"t\"}"))
                .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.error").value(CREATOR_ONLY));
        verify(repo, never()).update(any(), any(), any(), any(), anyBoolean(), any(), any(), any());
        verify(repo, never()).updateAsAssignee(any(), any(), any(), any(), anyBoolean(), any());
    }

    @Test void assigneeSaveAfterReassignmentIs404() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(assignedToMe()));
        when(repo.updateAsAssignee(any(), any(), any(), any(), anyBoolean(), any())).thenReturn(false);
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content(body(USER_ID))).andExpect(status().isNotFound());
    }

    @Test void creatorKeepsUnchangedAssigneeWithoutFriendship() throws Exception {
        when(repo.findAccessible(user, task, true))
                .thenReturn(Optional.of(taskDoc().append("assignedTo", friend).append("assignedToName", "Old")));
        when(repo.update(any(), any(), any(), any(), anyBoolean(), any(), any(), any())).thenReturn(true);
        when(users.find(friend)).thenReturn(Optional.of(new UserInfo("Pal", "pal@x.org")));
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content(body(FRIEND)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notify").doesNotExist());
        verify(repo).update(user, task, "t", "", false, friend, "Pal", null);
        when(users.find(friend)).thenReturn(Optional.empty());
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content(body(FRIEND)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notify").doesNotExist());
        verify(repo).update(user, task, "t", "", false, friend, "Old", null);
        verifyNoInteractions(friends);
    }

    // ---- toggle ----

    @Test void toggleSetsTargetValue() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(taskDoc()));
        when(repo.setCompleted(user, task, true)).thenReturn(true);
        mvc.perform(auth(put("/api/v1/tasks/" + TID + "/completed")).content("{\"completed\":true}"))
                .andExpect(status().isNoContent()).andExpect(content().string(""));
        verify(repo).setCompleted(user, task, true);
        verify(repo, never()).exists(any());
    }

    @Test void toggleMissing404ForeignAndMissingBody() throws Exception {
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.empty());
        when(repo.exists(task)).thenReturn(false);
        mvc.perform(auth(put("/api/v1/tasks/" + TID + "/completed")).content("{\"completed\":false}"))
                .andExpect(status().isNotFound());
        when(repo.exists(task)).thenReturn(true);
        mvc.perform(auth(put("/api/v1/tasks/" + TID + "/completed")).content("{\"completed\":false}"))
                .andExpect(status().isConflict());
        mvc.perform(auth(put("/api/v1/tasks/" + TID + "/completed")).content("{}")).andExpect(status().isBadRequest());
        verify(repo, never()).setCompleted(any(), any(), anyBoolean());
    }

    // ---- delete ----

    @Test void deleteOwnerSucceedsAssigneeAndStrangerGet409MissingGets404() throws Exception {
        when(repo.findAccessible(user, task, false)).thenReturn(Optional.of(taskDoc()));
        when(repo.delete(user, task)).thenReturn(true);
        mvc.perform(auth(delete("/api/v1/tasks/" + TID))).andExpect(status().isNoContent()).andExpect(content().string(""));
        when(repo.findAccessible(user, task, false)).thenReturn(Optional.empty());
        when(repo.exists(task)).thenReturn(true);
        mvc.perform(auth(delete("/api/v1/tasks/" + TID))).andExpect(status().isConflict());
        when(repo.exists(task)).thenReturn(false);
        mvc.perform(auth(delete("/api/v1/tasks/" + TID))).andExpect(status().isNotFound());
        mvc.perform(auth(delete("/api/v1/tasks/nope"))).andExpect(status().isBadRequest());
        verify(repo, times(1)).delete(any(), any());
        verify(repo, never()).findAccessible(any(), any(), eq(true));
    }

    // ---- assignee id spelling ----

    static final String HEX = "507f1f77bcf86cd7994390ab";
    static final String UPPER = "507F1F77BCF86CD7994390AB";
    static final String PADDED = " \u00a0507F1F77BCF86CD7994390AB\ufeff ";

    private static String body(String assignedTo) {
        return "{\"title\":\"t\",\"assignedTo\":\"" + assignedTo + "\"}";
    }

    private ObjectId pal() {
        ObjectId pal = new ObjectId(HEX);
        when(friends.areAcceptedFriends(user, pal)).thenReturn(true);
        when(users.find(pal)).thenReturn(Optional.of(new UserInfo("Pal", "pal@x.org")));
        when(users.find(user)).thenReturn(Optional.of(new UserInfo("Me", "me@x.org")));
        when(repo.insert(any(), any(), any(), any(), any(), any(), any())).thenReturn(task);
        when(repo.update(any(), any(), any(), any(), anyBoolean(), any(), any(), any())).thenReturn(true);
        return pal;
    }

    @Test void updateUnchangedAssigneeInAnySpellingDoesNotNotify() throws Exception {
        ObjectId pal = pal();
        for (Object stored : List.of(pal, HEX, UPPER)) {
            when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(taskDoc().append("assignedTo", stored)));
            for (String sent : List.of(HEX, UPPER, PADDED)) {
                mvc.perform(auth(put("/api/v1/tasks/" + TID)).content(body(sent)))
                        .andExpect(status().isOk()).andExpect(jsonPath("$.notify").doesNotExist());
            }
        }
        verify(repo, times(9)).update(user, task, "t", "", false, pal, "Pal", null);
    }

    @Test void selfAssignmentInAnySpellingNeverNotifies() throws Exception {
        ObjectId me = new ObjectId(HEX);
        String bearer = TestTokens.build(TestTokens.SECRET, JWSAlgorithm.HS256,
                TestTokens.claims(HEX, "denotes-web", "denotes-java-api", 60, 0));
        when(friends.areAcceptedFriends(me, me)).thenReturn(true);
        when(users.find(me)).thenReturn(Optional.of(new UserInfo("Me", "me@x.org")));
        when(repo.insert(any(), any(), any(), any(), any(), any(), any())).thenReturn(task);
        when(repo.findAccessible(me, task, true))
                .thenReturn(Optional.of(taskDoc().append("userId", me).append("createdBy", me)));
        when(repo.update(any(), any(), any(), any(), anyBoolean(), any(), any(), any())).thenReturn(true);
        for (String sent : List.of(UPPER, PADDED)) {
            mvc.perform(post("/api/v1/tasks").header("Authorization", "Bearer " + bearer)
                            .contentType(MediaType.APPLICATION_JSON).content(body(sent)))
                    .andExpect(status().isCreated()).andExpect(jsonPath("$.notify").doesNotExist());
            mvc.perform(put("/api/v1/tasks/" + TID).header("Authorization", "Bearer " + bearer)
                            .contentType(MediaType.APPLICATION_JSON).content(body(sent)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.notify").doesNotExist());
        }
    }

    @Test void newAssigneeInAnySpellingNotifiesOnCreateFirstAssignAndReassign() throws Exception {
        ObjectId pal = pal();
        for (String sent : List.of(UPPER, PADDED)) {
            mvc.perform(auth(post("/api/v1/tasks")).content(body(sent)))
                    .andExpect(status().isCreated()).andExpect(jsonPath("$.notify.to").value("pal@x.org"));
            for (Document before : List.of(taskDoc(), taskDoc().append("assignedTo", friend))) {
                when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(before));
                mvc.perform(auth(put("/api/v1/tasks/" + TID)).content(body(sent)))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.notify.to").value("pal@x.org"))
                        .andExpect(jsonPath("$.notify.toName").value("Pal"))
                        .andExpect(jsonPath("$.notify.fromName").value("Me"));
            }
        }
        verify(repo, times(2)).insert(user, "t", "", "Me", pal, "Pal", null);
        verify(repo, times(4)).update(user, task, "t", "", false, pal, "Pal", null);
    }

    @Test void whitespaceAssigneeIsUnassigned() throws Exception {
        pal();
        when(repo.findAccessible(user, task, true)).thenReturn(Optional.of(taskDoc()));
        mvc.perform(auth(put("/api/v1/tasks/" + TID)).content(body(" \u00a0\ufeff ")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notify").doesNotExist());
        verify(repo).update(user, task, "t", "", false, null, null, null);
        verifyNoInteractions(friends);
    }
}
