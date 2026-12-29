# Design: cv-topic-edit-detection

## Approach
Move the "was it edited" rule into one pure function that returns the reasons a topic counts as edited (empty means remove). `planUneditedCvCleanup` uses it, so the dialog counts and the delete stay consistent. New topics also store a title hash; existing topics use the conservative fallback.

`lib/jobReady/cvEdits.ts` (new):

`cvTopicEditReasons(doc, cvSubjectIds: Set<string>): CvEditReason[]`, on a raw topic document.

| Reason | True when |
| ------ | --------- |
| `description` | `!isCvTopicUnedited(doc.description \|\| "", doc.cvDescriptionHash)` (includes a missing hash) |
| `title` | with `cvTitleHash`: `sha256Hex(title) !== cvTitleHash`. Without: `cvKey` missing or `normalizeTopicKey(title) !== cvKey` |
| `parent` | `parentTopicId` is neither null/undefined nor `""` |
| `subject` | `subjectId` missing, or `String(subjectId)` not in `cvSubjectIds` |
| `links` | `linkedTopics` has at least one entry |
| `detached` | `cvEdited === true` |
| `saved` | no `cvTitleHash`, and `createdAt`/`updatedAt` missing or their times differ |

`title` is compared as stored (both write paths already apply `canonicalTitle`).

Why `cvEdited`: the cleanup unsets `parentTopicId` on a kept CV topic whose parent it removes. Without a marker, a topic whose only edit was the move would look untouched on the next run. Set `cvEdited: true` in that same `updateMany`.

## Changes to the plan
`planUneditedCvCleanup` reads `topics.find({ userId, source: "cv" })` and `subjects.find({ userId, source: "cv" }, { projection: { _id: 1 } })`, then classifies with `cvTopicEditReasons`. `cvIds` = no reasons, `keptIds` = the rest. Everything after that (subtree walk, which skips kept CV topics; `detachIds`; delete order; subject removal; reindex) is unchanged. One consequence: a CV topic nested under another now always has the `parent` reason, so it is kept.

`countUneditedCvCleanup` returns `{ topics, kept, subtopics, notes }`.

`listCvTopics` is unchanged (also used by `lib/jobReady/generation.ts`). `isCvTopicUnedited` keeps its meaning (description only).

## Report script
`scripts/report-cv-kept-topics.js`, following `scripts/report-untrimmed-topics.js` (`loadDotEnvLocal` from `./report-orphan-topics`, `--user`, exported pure functions, guarded `main`). Scripts are plain Node and cannot import the TS modules, so it carries a port of `stripInterviewFeedback` (with its root-node splitter), `normalizeTopicKey` and the table above. A Jest parity test runs the same cases through both.

It lists a CV topic when the old rule removes it (description hash matches) and the new rule returns any reason. Output: `user <id>` then `  topic <id>: title, saved`. Empty result: "No CV topics affected." Reads `topics` and `subjects` with projections only; no writes, and no `ensureAppIndexes`.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/jobReady/cvEdits.ts | create | `CvEditReason`, `cvTopicEditReasons` |
| lib/jobReady/cvTopicStore.ts | modify | `cvTitleHash` on insert; plan uses the rule; `cvEdited` on detach; `kept` in counts; doc comments |
| app/job-ready-actions.ts | modify | `getCvCleanupCounts` also returns `kept` |
| app/profile/CvSection.tsx | modify | Counts and copy |
| scripts/report-cv-kept-topics.js | create | Read-only report |
| package.json | modify | `cv:kept-topics` |
| lib/jobReady/__tests__/cvEdits.test.ts | create | Rule table |
| lib/jobReady/__tests__/cvTopicStore.test.ts | modify | Full CV doc fixtures, `subjects.find` mock |
| app/__tests__/job-ready-actions.test.ts | modify | `kept` |
| app/profile/__tests__/CvSection.test.tsx | modify | New copy and numbers |
| scripts/__tests__/report-cv-kept-topics.test.ts | create | Report and parity |
| MOCK_INTERVIEW_SETUP.md | modify | "Unedited topics" bullet, report command |
| .claude/skills/denotes-project/SKILL.md | modify | Command list |

## Data Model
`topics` documents with `source: "cv"` gain two optional fields:
- `cvTitleHash: string`: sha256 of the stored title, written on insert.
- `cvEdited: true`: written only when the cleanup detaches a kept topic.

Both save paths use `$set` on named fields, so they survive edits. No index or migration.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getCvCleanupCounts` | Yes (unchanged), flag `jobReady.cvOnboarding` | none | `{ success: true, topics, kept, subtopics, notes }` or `{ success: false, error }` |
| `deleteMyCv` | Yes (unchanged) | unchanged | unchanged |

## UI
`app/profile/CvSection.tsx` (already a client component). Under "Delete topics I haven't edited", when selected:

- With counts: "Removes N topic(s) you haven't edited and keeps M. Also deletes X subtopic(s) under them and Y note(s) on those subtopics."
- Loading or failed: "Subtopics under them, and those subtopics' notes, are deleted too."
- Then: "This cannot be undone. A topic is kept, with everything under it, if you changed its title, description or subject, moved it under another topic, or linked it. Older topics saved at any time are also kept. Notes directly on the removed topics are kept."

Use the existing `plural` helper. Label, feedback paragraph and success message are unchanged.

## Feature Flag / Env
None.
