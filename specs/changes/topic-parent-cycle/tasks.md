# Tasks: topic-parent-cycle

## Implementation Checklist
- [ ] 1. `lib/topics/parent.ts`: add messages, `normalizeParentId`, `isSelfParent`, `isInSubtree`.
- [ ] 2. `lib/topics/__tests__/parent.test.ts`: add tests, including message parity with `TopicService.java`.
- [ ] 3. `app/actions.ts` `topicFormInput` and `createTopic`: normalise the parent; drop `selfId`.
- [ ] 4. `app/actions.ts` `updateTopic`: single title check, self check, descendant check, Java 400 mapping.
- [ ] 5. `app/__tests__/topic-actions.parent.test.ts`: add tests for both paths.
- [ ] 6. `app/__tests__/topic-actions.java.test.ts`: replace the self-parent assertion.
- [ ] 7. `TopicService.java`: normalise in `create` and `update`; add both checks.
- [ ] 8. `TopicControllerTest.java`: replace the self-parent test; add cases.
- [ ] 9. `scripts/report-topic-parent-cycles.js`: add the read-only report.
- [ ] 10. `scripts/__tests__/report-topic-parent-cycles.test.ts`: add tests.
- [ ] 11. `package.json`: add `topics:parent-cycles`.
- [ ] 12. `backend/README.md`: document the new 400s and the deploy order.
- [ ] 13. `.claude/skills/denotes-project/SKILL.md`: list the script.

## Notes
- Task 1 before 2 to 6; message parity needs task 7.
- `app/__tests__/topic-actions.java.test.ts` and `topic-actions.sanitize.test.ts` mock `mongodb`'s `ObjectId`; any test that submits a 24-hex parent on update also needs `find(...).toArray()` on the collection mock.
- `topic-actions.sanitize.test.ts` uses a non-hex parent (`p1`) on create; it must keep passing.
- Do not run the report against a real database from tests.
- Verify: `npx tsc --noEmit`, `npm test`, `npm run build`, and `./gradlew test` in `backend/`.
