# Proposal: unedited-cv-topic-cleanup

## Problem Statement
`deleteUneditedCvTopics` (`lib/jobReady/cvTopicStore.ts`), run by "Delete CV" with "Delete topics I haven't edited", has these defects:

1. Its `$unset parentTopicId` step matches `parentTopicId` against ObjectIds, but the value is stored as a string. Children of a deleted CV topic are left with a dangling parent id.
2. The same mismatch affects the empty-subject check: `countDocuments({ subjectId: <ObjectId> })` misses topics whose `subjectId` is a string. `createTopic` and `updateTopic` store strings, so the CV subject can be deleted while it still holds kept topics.
3. Notes and `sharedTopics.topicIds` entries that point at a deleted CV topic are left dangling.

## Goals
- Subtopics under a deleted unedited CV topic are deleted recursively, with their notes (owner decision).
- A CV topic the cleanup keeps (edited) is never deleted: it and everything under it are preserved.
- Notes attached directly to a deleted CV topic are kept and become unattached.
- No `linkedTopics` or `sharedTopics.topicIds` entry references a deleted id.
- The CV subject is removed only when no topic references it, in either id form.
- The delete dialog says what else will be deleted, with counts.
- Every query and write is scoped to the user.

## Non-Goals
- No change to `deleteTopic`, `lib/topics/cascade.ts` or Java code. `backend/` has no CV cleanup equivalent.
- No change to what counts as "unedited" (description hash only). A CV topic that was only renamed, moved or linked is still removed, now together with its subtopics.
- No new tombstones, env vars or feature flags.
- No repair of data already orphaned (`npm run topics:orphans` reports it).
- `deleteSubject` matching `subjectId` as a string only is a separate matter.

## Acceptance Criteria
- [ ] Every descendant of a deleted unedited CV topic is deleted, at any depth, whether `parentTopicId` is stored as a string or an ObjectId. A parent cycle terminates.
- [ ] An edited (kept) CV topic nested anywhere under a deleted one is not deleted, and neither is anything under it, nor their notes.
- [ ] A kept CV topic whose direct parent is deleted becomes a top-level topic (no `parentTopicId`); its own subtopics stay under it.
- [ ] Notes on deleted descendants (string or ObjectId `topicId`) are deleted.
- [ ] Notes attached directly to deleted CV topics still exist with `topicId` null, including when one CV topic is nested under another. Other notes are unchanged.
- [ ] No topic's `linkedTopics` and none of the user's `sharedTopics.topicIds` contain any deleted id (CV topic or descendant).
- [ ] No CV tombstone (`dismissedCvKeys`) is added, so a fresh CV can regenerate the topics.
- [ ] The CV subject is kept when any remaining topic references it by string or ObjectId `subjectId`, and removed when none does.
- [ ] Every read and write is filtered by the user's id (`userId`, or `sharedBy` for `sharedTopics`).
- [ ] The result shape `{ removed, kept, subjectRemoved }` is unchanged, `removed`/`kept` count CV topics only, and one reindex runs only when something was removed.
- [ ] When nothing is unedited, no topic, note or share is written.
- [ ] With "Delete topics I haven't edited" selected, the dialog says that subtopics under them, and those subtopics' notes, are deleted too and that this cannot be undone, with the number of each. The numbers match what the delete then removes (for unchanged data).
- [ ] If the counts are loading or cannot be loaded, the dialog still shows the warning without numbers.
- [ ] Reading the counts writes nothing, requires a session and returns only numbers for that user.

## Background
- "Unedited" means the description, minus the interview-feedback section, hashes to `cvDescriptionHash` (`isCvTopicUnedited`). Every CV topic is therefore either removed or kept.
- CV topics are inserted as top-level topics. A user can later add subtopics, move topics, attach notes or share them.
- `deleteTopic` (`app/actions.ts`, from `delete-topic-cascade`) deletes the subtree and its notes, and tombstones the CV topics in it.
- The `job-ready-cv-onboarding` spec requires that this bulk delete adds no tombstones; `deleteMyCv` clears them.
