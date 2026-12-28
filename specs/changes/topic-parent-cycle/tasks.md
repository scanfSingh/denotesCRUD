# Tasks: topic-parent-cycle

## Implementation Checklist
- [x] 1. `lib/topics/parent.ts`: add messages, `normalizeParentId`, `isSameParent`, `isSelfParent`, `isInSubtree`.
- [x] 2. `lib/topics/__tests__/parent.test.ts`: add tests, including message parity with `TopicService.java`.
- [x] 3. `app/actions.ts` `topicFormInput` and `createTopic`: normalise the parent; drop `selfId`.
- [x] 4. `app/actions.ts` `updateTopic`: on the Mongo path read the stored parent and run the self and descendant checks only when it changes; on the Java path map the two 400 messages.
- [x] 5. `app/__tests__/topic-actions.parent.test.ts`: add tests for both paths, including an unchanged parent on an already-looped topic.
- [x] 6. `app/__tests__/topic-actions.java.test.ts`: replace the self-parent assertion.
- [x] 7. `TopicService.java`: normalise in `create` and `update`; run both checks only when the parent changes.
- [x] 8. `TopicControllerTest.java`: replace the self-parent test; add cases, including an unchanged parent on an already-looped topic.
- [x] 9. `scripts/report-topic-parent-cycles.js`: add the read-only report.
- [x] 10. `scripts/__tests__/report-topic-parent-cycles.test.ts`: add tests.
- [x] 11. `package.json`: add `topics:parent-cycles`.
- [x] 12. `backend/README.md`: document the new 400s and the deploy order.
- [x] 13. `.claude/skills/denotes-project/SKILL.md`: list the script.

## Notes
- Task 1 before 2 to 6; message parity needs task 7.
- `app/__tests__/topic-actions.java.test.ts` and `topic-actions.sanitize.test.ts` mock `mongodb`'s `ObjectId`; any Mongo-path test that submits a non-blank parent on update also needs `findOne` on the collection mock, plus `find(...).toArray()` when the parent changes to a 24-hex id.
- `topic-actions.sanitize.test.ts` uses a non-hex parent (`p1`) on create; it must keep passing.
- Do not run the report against a real database from tests.
- Verify: `npx tsc --noEmit`, `npm test`, `npm run build`, and `./gradlew test` in `backend/`.
