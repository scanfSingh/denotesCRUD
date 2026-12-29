# Signoff: cv-topic-edit-detection

Generated: 2026-12-29T14:41:43Z
Branch: fix/unedited-cv-topic-check (HEAD 2baee70)
Review attempt: 2. `rejection.md` is kept as history; this signoff supersedes it.

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | no unticked lines |
| 2 Spec conformance | pass | matches the updated design.md |
| 3 Acceptance criteria | pass | see below, including the note on criterion 6 |
| 4 Safety and hygiene | pass | session check unchanged; report only reads; console output is the report's own |
| 5 Jest | pass | 356 suites, 4300 tests |
| 6 tsc and build | pass | both exit 0 |

## Attempt 1 rejection items
1. User text after or inside the feedback section, or under their own heading: resolved (`lib/jobReady/cvEdits.ts:32-37`, `lib/jobReady/feedbackStore.ts`, report port).
2. Link-only topic deleted on a second run: resolved (`lib/jobReady/cvTopicStore.ts:240-247`).
3. Impossible parent-cycle fixture: resolved (`lib/jobReady/__tests__/cvTopicStore.test.ts:218`).

Both failure scenarios were re-probed with a temporary test (since removed) running the real insert, feedback and cleanup code on an in-memory Mongo. Every case kept the topic, on the first and second run, including a run that failed part way and was retried.

## Acceptance Criteria
- [x] Title change, including capitals only, keeps the topic: `lib/jobReady/cvEdits.ts:46-49`
- [x] Own description change keeps it; a generated feedback block alone does not count: `lib/jobReady/cvEdits.ts:45`, `lib/jobReady/feedbackStore.ts` (`cvFeedbackHash`)
- [x] A parent keeps it: `lib/jobReady/cvEdits.ts:50`
- [x] Missing or non-CV subject keeps it: `lib/jobReady/cvEdits.ts:51`
- [x] A link keeps it: `lib/jobReady/cvEdits.ts:52`
- [x] A new topic as generated is removed: `lib/jobReady/cvEdits.ts:39-60` (see the note below)
- [x] Existing topics are removed only when provably untouched: `lib/jobReady/cvEdits.ts:54-59`
- [x] A detached kept topic stays kept: `lib/jobReady/cvTopicStore.ts:258-261`
- [x] Kept topics' dependants are left alone: `lib/jobReady/cvTopicStore.ts:187-216`
- [x] Dialog numbers and text: `app/profile/CvSection.tsx:308-316`, `lib/jobReady/cvTopicStore.ts:285-298`
- [x] Warning without numbers while loading or unavailable: `app/profile/CvSection.tsx:312`
- [x] Read-only report: `scripts/report-cv-kept-topics.js`, `package.json` (`cv:kept-topics`)
- [x] Report and app agree on shared cases: `scripts/__tests__/report-cv-kept-topics.test.ts:68`

## Note on criterion 6: "removed, even if it was saved without changes"
This overstates what happens. The description is compared byte for byte, and a save re-serialises some generated HTML even when the user changes nothing:

- an apostrophe or double quote is stored by the generator as `&#39;` or `&quot;` and saved back as the literal character;
- `<hr>`, which precedes the interview-feedback section, is saved back as `<hr />`.

Both were confirmed with the real `sanitizeHtml`. So a new topic is removed after a no-change save only if its description has neither. Otherwise it is kept. Once re-serialised, later feedback does not restore `cvFeedbackHash`, so it stays kept.

This is accepted under the owner's "keep when unsure" decision: the error is only towards keeping, no data is lost, the dialog's counts come from the same rule, and the topic can be deleted by hand. The dialog may therefore keep a topic the user does not think they changed. The report does not list the apostrophe or quote case, because the earlier rule kept those too.

A later improvement could compare a canonical form of the description on both sides.

## Known issues
- Topics that received feedback before this change have no `cvFeedbackHash` and are kept.
- Running `npm run cv:kept-topics` against a real database is an owner step; it was not run.
