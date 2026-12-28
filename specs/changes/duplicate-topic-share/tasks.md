# Tasks: duplicate-topic-share

## Implementation Checklist
- [ ] Add `normalizeShareIds` in `lib/topics/shareIds.ts` with unit tests.
- [ ] Use it in `shareTopics` (`app/actions.ts`) for topic and recipient ids, in the order in `design.md`, and lowercase stored ids in the merge.
- [ ] Add `app/__tests__/actions.shareTopics.test.ts`.
- [ ] Change the fixture topic id `"top1"` in `app/__tests__/actions.email-privacy.test.ts` to a 24-hex id.
- [ ] Add `scripts/report-duplicate-shares.js` and its test.
- [ ] Add the `topics:duplicate-shares` script to `package.json`.
- [ ] List the script in `.claude/skills/denotes-project/SKILL.md`.

## Notes
- The test fake for `find` with `_id: { $in }` must return each document once, as Mongo does; otherwise the ownership cases prove nothing.
- Use the real `ObjectId` from `mongodb` in the new test so case handling is real.
- Do not add a read-side dedupe or touch `backend/`.
- The report must not contain any write call.
