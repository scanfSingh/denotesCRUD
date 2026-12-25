# Design: unedited-cv-topic-cleanup

## Decisions
- **Cascade** (owner decision): subtopics of a deleted unedited CV topic are deleted with their notes, as `deleteTopic` does. This includes user-written and edited non-CV topics, which is why the dialog must say so.
- **Kept CV topics are excluded from the cascade**: the walk does not enter a CV topic the cleanup keeps, so that topic and its whole subtree survive. Those whose direct parent is deleted become top-level. The cleanup never deletes a topic it would itself keep. An unedited CV topic nested under a kept one is still removed, with its own subtree, because it is unedited.
- **Notes on the deleted CV topics** are unattached, not deleted. Only notes on their descendants are deleted.
- **No tombstones.** `deleteTopic` tombstones CV topics the user chose to delete. Here the only CV topics ever deleted are the unedited ones this bulk action targets (kept ones are excluded from the cascade), and `deleteMyCv` deliberately adds none and clears existing ones. Adding them would stop a fresh CV from regenerating topics.

## Approach
Put the read-only planning in one function so the dialog counts and the delete cannot disagree.

`planUneditedCvCleanup(userId)` in `lib/jobReady/cvTopicStore.ts`:

1. `listCvTopics(userId)`; split into `cvIds` (unedited) and `keptIds`.
2. If `cvIds` is non-empty, read the user's topics once (`find({ userId }, { projection: { parentTopicId: 1 } })`).
3. For each id in `cvIds`, call `collectSubtree(findChildren, id)` from `lib/topics/cascade.ts`, where `findChildren` filters the in-memory list by `String(parentTopicId)` and omits `keptIds`. Union the results. `descendantIds` = union minus `cvIds`, so a nested unedited CV topic counts as a CV topic.
4. `detachIds` = kept CV topics whose `String(parentTopicId)` is in `cvIds` or `descendantIds`.

`deleteUneditedCvTopics` uses the plan. With `allIds` = `cvIds` + `descendantIds`, and `objectIds` their ObjectId forms, when `cvIds` is non-empty:

1. `topics.updateMany({ userId, linkedTopics: { $in: objectIds } }, { $pull: ... })`
2. `notes.updateMany({ userId, topicId: { $in: idForms(cvIds) } }, { $set: { topicId: null } })`
3. `notes.deleteMany({ userId, topicId: { $in: idForms(descendantIds) } })`, only if there are descendants
4. `sharedTopics.updateMany({ sharedBy: userId, topicIds: { $in: objectIds } }, { $pull: { topicIds: { $in: objectIds } } })`
5. `topics.updateMany({ userId, _id: { $in: <detachIds as ObjectIds> } }, { $unset: { parentTopicId: "" } })`, only if any
6. `topics.deleteMany({ userId, _id: { $in: objectIds } })` (no `source` filter, since descendants need not be CV topics)

Dependents go first so a failed run can be repeated. The empty-subject check becomes `countDocuments({ userId, subjectId: { $in: idForms([subject._id.toString()]) } })` and runs on every call, as today.

`countUneditedCvCleanup(userId)` returns `{ topics, subtopics, notes }`: `cvIds.length`, `descendantIds.length`, and `notes.countDocuments` with the step 3 filter (0 without a query when there are no descendants).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/jobReady/cvTopicStore.ts | modify | Add the plan and count functions; rewrite the delete steps and doc comment |
| app/job-ready-actions.ts | modify | Add `getCvCleanupCounts()` |
| app/profile/CvSection.tsx | modify | Warning with counts under the delete radio |
| lib/jobReady/__tests__/cvTopicStore.test.ts | modify | New mocks; drop the fake `mongodb` mock in favour of real `ObjectId` and hex ids |
| app/__tests__/job-ready-actions.test.ts | modify | Cover `getCvCleanupCounts`; add it to the store mock |
| app/profile/__tests__/CvSection.test.tsx | modify | Add `getCvCleanupCounts` to the action mock; test the copy |
| MOCK_INTERVIEW_SETUP.md | modify | "Unedited topics" bullet |
| specs/changes/java-common-flag/roadmap.md | modify | List `getCvCleanupCounts` (slice S7) and update the action counts |

## Data Model
No schema change. Writes: `topics` (descendants and unedited CV docs deleted, `parentTopicId` unset on some kept CV topics, `linkedTopics` pulled), `notes` (set to `topicId: null` or deleted), `sharedTopics.topicIds` pulled, `subjects` possibly deleted.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getCvCleanupCounts()` (new) | Yes (`getCurrentUserId`), gated by `jobReady.cvOnboarding` | none | `{ success: true, topics, subtopics, notes }` or `{ success: false, error }`; errors logged with `logError` |
| `deleteMyCv` (signature unchanged) | Yes | `{ deleteTopics, scrubPastInterviews }` | unchanged |

## UI
`CvSection` (already a client component). The counts are fetched when "Delete topics I haven't edited" is selected, and refetched on each new selection; stale counts are not shown. Text below the radio, shown only while it is selected:

- With counts: "Also deletes N subtopic(s) under them and M note(s) on those subtopics. This cannot be undone." Use the correct singular or plural; zeros are shown as numbers.
- Loading or failed: "Subtopics under them, and those subtopics' notes, are deleted too. This cannot be undone."
- Followed by: "Topics you edited from your CV are kept, with everything under them. Notes directly on the removed topics are kept."

The radio label, the feedback paragraph and the success message are unchanged. The confirm button is not blocked while counts load.

## Feature Flag / Env
None. Existing `jobReady.cvOnboarding` gates both actions.
