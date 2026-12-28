# Tasks: linktopics-self-link-case

## Implementation Checklist
- [ ] 1. `app/actions.ts`: lowercase both ids in `linkTopics`; one self check above the Java/Mongo split; remove the two old checks.
- [ ] 2. `app/actions.ts`: lowercase both ids in `unlinkTopics` (no self check).
- [ ] 3. `app/__tests__/topic-link-actions.java.test.ts`: replace the "quirk 16" test and add the TypeScript cases in `test.md`.
- [ ] 4. `TopicLinkService.link`: reject equal `ObjectId`s with 400 before the ownership lookups.
- [ ] 5. `TopicLinkRequest.java`: correct the Javadoc.
- [ ] 6. `TopicLinkControllerTest.java`: replace `uppercaseHexSelfLinkIsNotFixedInJava` and add the Java cases in `test.md`.
- [ ] 7. `scripts/report-orphan-topics.js`: export `loadDotEnvLocal`.
- [ ] 8. `scripts/report-topic-self-links.js`: add the read-only report.
- [ ] 9. `scripts/__tests__/report-topic-self-links.test.ts`: add tests.
- [ ] 10. `package.json`: add `topics:self-links`.
- [ ] 11. Docs: `backend/README.md`, `QUICK_START.md`, `.claude/skills/denotes-project/SKILL.md`.

## Notes
- Run `npm test`, `npx tsc --noEmit`, `npm run build`, and `./gradlew test` in `backend/`. The Java tests are not part of the Next.js commands, so run them explicitly.
- Do not add a self check to `unlinkTopics` or `TopicLinkService.unlink`.
- Tests mock Mongo. Do not run the report against a real database from tests or during implementation.
- Do not touch the follow-up sites listed in `proposal.md`.
