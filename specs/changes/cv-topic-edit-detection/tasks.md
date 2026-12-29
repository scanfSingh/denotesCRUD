# Tasks: cv-topic-edit-detection

## Implementation Checklist
- [x] Add `lib/jobReady/cvEdits.ts` with `cvTopicEditReasons`, and its tests
- [x] Write `cvTitleHash` in `insertCvTopic`
- [x] Classify with `cvTopicEditReasons` in `planUneditedCvCleanup`
- [x] Set `cvEdited: true` when detaching kept topics
- [x] Return `kept` from `countUneditedCvCleanup` and update `cvTopicStore` doc comments and tests
- [x] Return `kept` from `getCvCleanupCounts`, with tests
- [x] Update counts and copy in `CvSection.tsx`, with tests
- [x] Add `scripts/report-cv-kept-topics.js` and the `cv:kept-topics` npm script
- [x] Add report and TS parity tests
- [x] Update `MOCK_INTERVIEW_SETUP.md` and the skill command list

## Notes
- Unsure always means keep. No code path may treat a missing field as "unedited".
- The plan must read subjects by `source: "cv"` for all matches, not `findOne` (duplicates are possible).
- `cvKey` and `cvTitleHash` come from the same title at insert; never recompute either on update.
- Existing store tests that expect a nested unedited CV topic to be removed, or use bare CV docs, must change to match the new rule.
- Run `npx tsc --noEmit`, `npm test`, `npm run build`.
