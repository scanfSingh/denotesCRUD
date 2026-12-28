# Tasks: share-record-race

## Implementation Checklist
- [ ] Add `ensureShareIndexes` in `lib/topics/shareIndexes.ts` with its test
- [ ] Update the comment in `lib/db/indexes.ts` to list `sharedTopics` among collections that create their own indexes (no `APP_INDEXES` entry)
- [ ] Replace the per-recipient read-modify-write in `shareTopics` with the pipeline upsert and call `ensureShareIndexes`
- [ ] Update `app/__tests__/actions.shareTopics.test.ts` for the upsert and add the race, literal-name and index-failure cases
- [ ] Update the `shareTopics` case in `app/__tests__/actions.email-privacy.test.ts`
- [ ] Add the repeated-pair section to `scripts/report-duplicate-shares.js` with tests
- [ ] Add `scripts/merge-duplicate-share-records.js` with tests
- [ ] Add `topics:merge-share-records` to `package.json`
- [ ] Update the Commands list in `.claude/skills/denotes-project/SKILL.md` (report description and the new script, marked as writing only with `--apply`)

## Notes
- Do not add `$setOnInsert` or `$addToSet` to the pipeline update; neither is valid there.
- Do not add the index to `APP_INDEXES` (see design Approach).
- Do not run the merge script or the report against a real database from this change.
