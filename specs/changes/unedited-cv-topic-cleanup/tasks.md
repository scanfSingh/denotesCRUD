# Tasks: unedited-cv-topic-cleanup

## Implementation Checklist
- [x] Add `planUneditedCvCleanup` using `collectSubtree`, excluding kept CV topics' subtrees
- [x] Rewrite the delete steps in `deleteUneditedCvTopics` from the plan (links, notes, shares, detach, delete)
- [x] Match both `subjectId` forms in the empty-subject count; update the doc comment
- [x] Add `countUneditedCvCleanup` (read-only)
- [x] Add the `getCvCleanupCounts` server action
- [x] Show the warning and counts in `CvSection`
- [x] Update and extend the three test files per test.md
- [x] Update the "Unedited topics" bullet in `MOCK_INTERVIEW_SETUP.md`: subtopics and their notes are deleted, kept CV topics and their subtrees are preserved, notes on removed CV topics are kept

## Notes
- Do not call `dismissCvKeys` or `addDismissedCvKey`.
- `idForms` returns an ObjectId form only for 24-hex ids, so test ids must be hex.
- `topics.find` is now called twice (CV list, then all user topics); mocks must distinguish them.
- `app/__tests__/job-ready-feedback-docs.test.ts` asserts on `MOCK_INTERVIEW_SETUP.md`; keep its expected wording.
