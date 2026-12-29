# Proposal: cv-topic-edit-detection

## Decisions to check

1. **What counts as an edit.** A CV topic is kept when any of these differs from how it was generated: **title, description** (interview feedback still ignored), **parent** (it was moved under another topic), **subject** (moved out of the CV subject, or the subject removed), **links** (it has at least one linked topic).
2. **Not counted (recommended, unchanged from PR #56):** notes attached to the topic, subtopics under it, and sharing it. Notes survive as unattached notes, and subtopics and their notes are deleted with the warning you approved in PR #56. The cost: the note loses its attachment, hand-written subtopics are lost, and a friend loses access to a shared topic. If any of these should keep the topic instead, say which.
3. **Existing CV topics (they only have a description hash).** The original title is only partly recoverable: `cvKey` is the title lower-cased with spaces collapsed, so it cannot reveal a change of capitals or spacing. **Recommended (safe direction):** remove an existing topic only if it matches on everything in 1 **and** has never been written since creation (`updatedAt` equals `createdAt`). Otherwise keep it.
   - The cost: existing topics that were saved with no real change, or that received interview feedback, are now kept. You can still delete them by hand.
   - Alternative: ignore `updatedAt` for topics with a feedback section. More get removed, but a capitals-only rename on such a topic would be lost.
4. **Report.** `npm run cv:kept-topics` (read-only) lists the topics the old rule would delete and the new rule keeps, with the reason.

## Problem Statement
"Delete CV" with "Delete topics I haven't edited" decides whether a CV topic was edited from its description alone (`isCvTopicUnedited`, `lib/jobReady/feedbackSection.ts`). A topic the user renamed, moved, re-filed or linked is treated as untouched and deleted, with its subtopics and their notes. This loses user data.

## Goals
- A CV topic the user changed (title, description, parent, subject, links) is never removed by the bulk delete.
- Existing topics are kept whenever it cannot be shown that they are untouched.
- The confirm dialog's numbers and text match the new rule.
- The owner can see which topics the old rule would have lost.

## Non-Goals
- No change to how notes, subtopics, shares or links of a removed topic are handled (PR #56).
- No change to `deleteTopic`, `lib/topics/cascade.ts` or `backend/`. CV cleanup exists only in Next: `backend/` reads CV topics (daily practice, topic DTO, topic delete) but never decides "edited", so there is no Java change or Java test.
- No backfill or migration of existing topics. No repair of data already deleted (it cannot be recovered).
- No new env vars or feature flags.
- No change to `deleteSubject`.

## Acceptance Criteria
- [ ] A CV topic whose title was changed, including only capitals (for topics generated after this change), is kept.
- [ ] A CV topic whose own description was changed is kept, and an appended interview-feedback section alone still does not count, for topics generated after this change.
- [ ] A CV topic that has a parent is kept.
- [ ] A CV topic with no subject, or a subject that is not one of the user's `source: "cv"` subjects, is kept. A `subjectId` stored as a string or an ObjectId compares the same.
- [ ] A CV topic with at least one linked topic is kept.
- [ ] A CV topic generated after this change that matches its generated state on all of the above is removed, even if it was saved without changes.
- [ ] An existing CV topic (no `cvTitleHash`) is removed only if all of the above match, its title matches `cvKey` and `updatedAt` equals `createdAt`. A missing `cvKey`, `createdAt`, `updatedAt` or description hash keeps it.
- [ ] A kept CV topic that the cleanup makes top-level (its parent is removed) is still kept by a later cleanup.
- [ ] A kept CV topic's notes, subtopics, links and shares are not removed or detached by the cleanup, except where PR #56 already removes references to the removed topics.
- [ ] The dialog shows how many CV topics will be removed and kept, plus the subtopic and note numbers, and these match what the delete does (for unchanged data). It says what counts as an edit and that older topics saved at any time are kept.
- [ ] While counts are loading or unavailable, the dialog shows the warning without numbers.
- [ ] `npm run cv:kept-topics` lists, per user, ids and reason codes (never text) of CV topics the old rule deletes and the new rule keeps, supports `--user <id>`, and writes nothing.
- [ ] The report's rule gives the same answer as the app's rule on the shared test cases.

## Background
- `insertCvTopic` (`lib/jobReady/cvTopicStore.ts`) creates a top-level topic in the CV subject with `linkedTopics: []`, `createdAt === updatedAt`, `cvKey` and `cvDescriptionHash` (hash of the trimmed HTML since PR #68). `cvKey` is `normalizeTopicKey(title)` (`lib/interview/progress.ts`), set in `parsePlan` (`lib/jobReady/cvPlanner.ts`).
- `updateTopic` (`app/actions.ts`) and Java `TopicService` set `updatedAt` on every save. `linkTopics` does not.
- Interview feedback writes (`lib/jobReady/feedbackStore.ts`) also set `updatedAt`.
- `deleteSubject` unsets `subjectId` only where it is stored as a string, so an untouched CV topic (ObjectId) can point at a deleted subject. The rule keeps it.
- `planUneditedCvCleanup` is shared by the delete and `getCvCleanupCounts` (PR #56).
