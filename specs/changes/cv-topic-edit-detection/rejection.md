# Rejection: cv-topic-edit-detection

Generated: 2026-12-29
Branch: fix/unedited-cv-topic-check (HEAD d680b71)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | all ticked |
| 2 Spec conformance | pass | code follows design.md; issues 1 and 2 are gaps the design shares |
| 3 Acceptance criteria | FAIL | two ways a user-changed CV topic is still deleted; one unrealistic test |
| 4 Safety and hygiene | pass | session check unchanged; report only reads |
| 5 Jest | pass | 356 suites, 4260 tests |
| 6 tsc and build | pass | both exit 0 |

Issues 1 and 2 were reproduced with a temporary Jest test (since removed).

## Issue 1: the user's own text at or below "Interview feedback" is not seen as an edit

`lib/jobReady/cvEdits.ts:36` uses `isCvTopicUnedited`, which calls `stripInterviewFeedback`
(`lib/jobReady/feedbackSection.ts:226-233`). That drops everything from the heading to the end of the
document. For a topic with `cvTitleHash`, all of these give `[]` (the topic, its subtopics and their
notes are deleted):
- a paragraph typed after the last feedback list (the natural place to add notes on the page);
- text added inside a generated feedback list item;
- the user's own "Interview feedback" heading with notes under it, with no generated block at all.

Fails: "A CV topic whose own description was changed is kept, and an appended interview-feedback
section alone still does not count", and the goal that a changed topic is never bulk deleted.
Existing topics are covered by the `saved` reason; new ones are not. The old rule had the same hole.

Fix (suggested):
- In `lib/jobReady/feedbackStore.ts` `writeBlock`, if `previous` is untouched
  (`sha256Hex(previous)` equals `cvDescriptionHash` or `cvFeedbackHash`), `$set`
  `cvFeedbackHash: sha256Hex(next)` in the same update. Otherwise leave the hash alone, so earlier
  user text is never absorbed into it.
- In the edit rule, the description is unedited only if the whole stored description hashes to
  `cvDescriptionHash` or `cvFeedbackHash`. Do not strip the section.
- Mirror this in `scripts/report-cv-kept-topics.js` (add `cvFeedbackHash` to `TOPIC_FIELDS`). The
  report's "old rule would delete it" test (line 124) must then use the old stripped-hash check, not
  the absence of the `description` reason.
- Update design.md (it says `isCvTopicUnedited` keeps its meaning).
- Add tests for the three cases above, and for a generated feedback block still not counting.

## Issue 2: a topic kept only for its links is deleted on the next run

`lib/jobReady/cvTopicStore.ts:239` pulls the removed ids from every `linkedTopics`. A kept CV topic K
linked to a subtopic under an unedited CV topic has that subtopic deleted and the link pulled, with no
marker. Next run: K has `linkedTopics: []`, no reasons, and is deleted.
Reproduced: run 1 `removed 1, kept 1`; counts for the resulting state `topics 1, kept 0`.
It also happens if a run fails after line 239 and is retried.

Fails: "A CV topic with at least one linked topic is kept" and the goal above. Same problem that
`cvEdited` already solves for the lost parent.

Fix: have the plan return the kept ids, and BEFORE the `$pull` run
`updateMany({ userId, _id: { $in: keptObjectIds }, linkedTopics: { $in: objectIds } }, { $set: { cvEdited: true } })`.
Add a store test asserting the write and its order (existing tests read `updateMany.mock.calls[0]` as
the pull), and update the design.md `detached` row.

## Issue 3: "terminates on a parent cycle" uses an impossible state

`lib/jobReady/__tests__/cvTopicStore.test.ts`, "terminates on a parent cycle": topic 1 has no parent in
the CV read but `parentTopicId: hex(11)` in the all-topics read. It is one document. With consistent
data a CV topic in a loop has a parent, so it is kept; and a loop cannot be reached from a parentless
root, since each topic has one parent. The test does reach the visited set, but only on data that
cannot exist. `collectSubtree` cycle safety itself is covered in `lib/topics/__tests__/cascade.test.ts:42`.

Fix: replace it with a consistent fixture: CV topic 1 with `parentTopicId: hex(11)` in both reads,
10 under 1, 11 under 10, plus a second unedited parentless CV topic. Assert the call returns, only the
second topic is deleted, and nothing in the loop is written to or deleted.

## Checked and fine
- Title, parent, subject and links are each detected; `saved` keeps existing topics when unsure,
  including missing fields and invalid dates.
- Parent-removal detach sets `cvEdited` (subject to issue 2 for links).
- Dialog counts and delete share one plan.
- Report JS matches the TS rule on reading both; parity tests pass; it only calls `find`.
- `t as CvTopicDoc` is acceptable: fields are read defensively, and a badly typed description would
  throw during planning, before any write.
