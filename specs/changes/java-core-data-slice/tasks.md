# Tasks: java-core-data-slice

## Implementation Checklist
- [x] 1. Shared vectors: one-off Node script (scratchpad, not committed) runs `maskEmail`, `maskEmailsInText`, `clampName`, `sanitizeStoredName`, `publicDisplayName` over the cases in design.md and writes `backend/src/test/resources/vectors/public-names.json`.
- [x] 2. `lib/privacy/__tests__/publicNameVectors.test.ts`: assert the TS functions equal every vector.
- [x] 3. Java: move `JsWhitespace` to `com.denotes.api.common` (public); update daily-practice imports; existing tests pass unchanged.
- [x] 4. Java: `privacy.MaskEmail` and `privacy.PublicNames` (`clampName`, `maskEmailsInText`, `sanitizeStoredName`, `publicDisplayName`) + `PublicNamesVectorsTest`.
- [x] 5. Java: `friends.FriendshipLookup` interface and `MongoFriendshipLookup` (exact `$or` filter, caller id from the token only, boolean result) + filter-shape test.
- [x] 6. Java: subjects `SubjectRequest`, `SubjectDto`, `SubjectRepository`, `MongoSubjectRepository` (`title` asc server-side sort, `deleteSubject` unset-then-delete order).
- [x] 7. Java: `SubjectService` and `SubjectController` (`/api/v1/subjects`, statuses per design).
- [x] 8. Java: tasks `TaskRequest`, `TaskDto`, `TaskWriteResponse`, `UserNameLookup`, `TaskRepository`, `MongoTaskRepository` (scoped `$or` filters, projection-only existence probe, `$unset` rules, `createdAt` desc).
- [x] 9. Java: `TaskService` (rule order: title, task lookup, permission 409, friend 422, write; `notify` computation; name backfill) and `TaskController` (`/api/v1/tasks`, `/{id}/completed`).
- [x] 10. Java: topic links `TopicLinkRequest`, `TopicLinkRepository`, `MongoTopicLinkRepository`, `TopicLinkService`, `TopicLinkController` (`/api/v1/topic-links`).
- [x] 11. Java tests: `SubjectControllerTest`, `MongoSubjectRepositoryTest`, `TaskControllerTest`, `MongoTaskRepositoryTest`, `TopicLinkControllerTest`, `MongoTopicLinkRepositoryTest`; add the new routes to `JwtSecurityTest`; log-redaction case for a task body.
- [x] 12. `lib/javaApi/config.ts`: add the three registry entries and `isJava{Subjects,Tasks,TopicLinks}Enabled()`; update `config.test.ts` (pinned registry, new areas independent, truth table).
- [x] 13. `lib/javaApi/subjectsClient.ts` + test.
- [x] 14. `lib/javaApi/tasksClient.ts` (including `toTask`, `notify` typing) + test.
- [x] 15. `lib/javaApi/topicLinksClient.ts` + test.
- [x] 16. `app/actions.ts`: `subjectFormInput` helper and Java branches in `createSubject`, `getSubjects`, `getSubject`, `updateSubject`, `deleteSubject` (non-24-hex id routes to Mongo).
- [x] 17. `app/actions.ts`: `taskFormInput` helper (deadline to ms, Invalid Date to 0) and Java branches in `createTask`, `getTasks`, `updateTask`, `deleteTask`, `toggleTask` (status mapping, `notify` email).
- [x] 18. `app/actions.ts`: Java branches in `linkTopics`, `unlinkTopics` (self-link check stays first, raw string compare).
- [x] 19. Jest: `app/__tests__/{subject,task,topic-link}-actions.java.test.ts`.
- [x] 20. Docs: `FEATURE_FLAGS.md`, `QUICK_START.md`, `backend/README.md` (contracts, status codes, deploy-order warning), SKILL.md (layout and env names; note areas count).
- [x] 21. Confirm the S1 rows and heading in `specs/changes/java-common-flag/roadmap.md` read `done (JAVA_API_SUBJECTS|TASKS|TOPIC_LINKS)` (already edited in the spec stage); run `app/__tests__/java-roadmap.test.ts`.
- [x] 22. Run `./gradlew test` (backend), `npm test`, `npx tsc --noEmit`, `npm run build`.

## Notes
- Order: 1-5 are shared groundwork; 6-11 (Java) and 12-15 (Next clients) are independent; 16-18 depend on 12-15; 19 after 16-18; docs last.
- Task 3 is a pure move; if a daily-practice test needs editing, stop and re-evaluate.
- Do not add sanitization, Java-side trimming or date parsing, indexes, transactions, tiebreak sorts, or fixes for the preserved quirks (see proposal Background 1-16).
- Registry entries ship in this PR with the endpoints (roadmap rule 2); do not split them.
- Never read or print `.env.local`; tests use dummy secrets.
