# Test Plan: cv-topic-edit-detection

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Title change | Rename and capitals-only rename give `title`; the delete leaves the topic | lib/jobReady/__tests__/cvEdits.test.ts, cvTopicStore.test.ts | mongodb, reindex |
| 2 | Description change | Edited text gives `description`, including text after or inside the feedback section or under the user's own heading; a generated block only gives nothing; the feedback write stores `cvFeedbackHash` only on untouched text | lib/jobReady/__tests__/cvEdits.test.ts, feedbackStore.test.ts | topics collection |
| 3 | Parent | String and ObjectId parent give `parent`; null and "" do not | lib/jobReady/__tests__/cvEdits.test.ts | none |
| 4 | Subject | Missing, foreign and deleted ids give `subject`; string and ObjectId CV ids do not; either of two CV subjects matches | lib/jobReady/__tests__/cvEdits.test.ts, cvTopicStore.test.ts | mongodb |
| 5 | Links | One link gives `links`; empty or missing does not | lib/jobReady/__tests__/cvEdits.test.ts | none |
| 6 | New topic removed | Insert writes `cvTitleHash`; matching topic with a later `updatedAt` is removed | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb |
| 7 | Existing topics | Untouched is removed; differing times, changed `cvKey` match, and each missing field keep it | lib/jobReady/__tests__/cvEdits.test.ts | none |
| 8 | Stays kept after detach | Detach write sets `cvEdited: true`; kept topics linking to removed ones are marked before the link pull; such a doc gives `detached` | lib/jobReady/__tests__/cvTopicStore.test.ts, cvEdits.test.ts | mongodb |
| 9 | Kept topic's dependants | No write targets a renamed topic, its subtree or their notes | lib/jobReady/__tests__/cvTopicStore.test.ts | mongodb |
| 10 | Dialog numbers and text | Counts equal the delete's `removed`/`kept`; dialog shows them and the edit rule | cvTopicStore.test.ts, app/__tests__/job-ready-actions.test.ts, app/profile/__tests__/CvSection.test.tsx | mongodb, auth, actions |
| 11 | Loading or failed | Warning without numbers | app/profile/__tests__/CvSection.test.tsx | actions |
| 12 | Report | Lists only old-deletes/new-keeps with reasons, no text; `--user` validated; only `find` is called | scripts/__tests__/report-cv-kept-topics.test.ts | fake collections |
| 13 | Parity | Same cases give the same reasons from TS and script, including feedback-section HTML | scripts/__tests__/report-cv-kept-topics.test.ts | none |

## Notes
- Fixtures contain no real data; Mongo is always mocked.
- No Java tests: `backend/` has no CV cleanup.
- Running the report against a real database is an owner step and is not unit-tested.
