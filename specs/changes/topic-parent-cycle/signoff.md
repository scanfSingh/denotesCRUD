# Signoff: topic-parent-cycle

Generated: 2026-12-28T18:25:05Z
Branch: fix/topic-parent-cycle (9a60ed9, not behind origin/main 4cb965a)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | 13 of 13 ticked |
| 2 Spec conformance | pass | Diff matches design.md Impacted Files, apart from the AC10 test in TopicsEditView.test.tsx listed in test.md |
| 3 Acceptance criteria | pass | See below. Replaced assertions are the ones AC12 requires |
| 4 Safety and hygiene | pass | Lookups scoped by session or token user; no new env var or flag; report script only reads |
| 5 Jest | pass | 339 suites, 3970 tests |
| 6 Type-check, build | pass | `tsc --noEmit` and `npm run build` exit 0 |
| extra: backend | pass | `./gradlew test --rerun-tasks`: 208 tests, 0 failures, 0 skipped |

## Acceptance Criteria
- [x] AC1 self-parent, Mongo — `app/actions.ts:1164`; `app/__tests__/topic-actions.parent.test.ts:88`
- [x] AC2 own id sent to Java — `app/actions.ts:910`; `app/__tests__/topic-actions.parent.test.ts:196`
- [x] AC3 descendant, Mongo — `app/actions.ts:1169`; `app/__tests__/topic-actions.parent.test.ts:96`
- [x] AC4 Java 400s — `backend/src/main/java/com/denotes/api/topics/TopicService.java:82`; `TopicControllerTest.java:143,152`
- [x] AC5 message mapping — `app/actions.ts:1125`; `app/__tests__/topic-actions.parent.test.ts:196,203`
- [x] AC6 allowed moves — `app/actions.ts:1187`, `TopicService.java:57`; `topic-actions.parent.test.ts:115,124`, `TopicControllerTest.java:93,105,163`
- [x] AC7 canonical id — `app/actions.ts:984`, `TopicService.java:166`; `topic-actions.parent.test.ts:175,209`, `TopicControllerTest.java:217`
- [x] AC8 loop and cap — `lib/topics/parent.ts:26`, `TopicService.java:82`; `topic-actions.parent.test.ts:142,147`, `TopicControllerTest.java:207`
- [x] AC9 repair — `app/actions.ts:1163`; `topic-actions.parent.test.ts:155`, `TopicControllerTest.java:189`
- [x] AC9a unchanged parent — `app/actions.ts:1163`, `TopicService.java:62`; `topic-actions.parent.test.ts:167`, `TopicControllerTest.java:173`
- [x] AC10 picker and error — `app/topics/components/ParentTopicSelector.tsx:68`, `app/topics/TopicsEditView.tsx:273`; `EditorPane.test.tsx:239`, `TopicsEditView.test.tsx`
- [x] AC11 report — `scripts/report-topic-parent-cycles.js:18`; `scripts/__tests__/report-topic-parent-cycles.test.ts`
- [x] AC12 old assertions replaced — `app/__tests__/topic-actions.java.test.ts:151`, `TopicControllerTest.java:105`
- [x] AC13 no new env var or flag — verified from the diff

## Known issues
- A legacy uppercase-string `parentTopicId` is not followed by the move check or the delete walk (both sides, case-sensitive), matching `buildTree`, which treats it as dangling. Accepted: the design calls it a dangling link, and an unchanged value is never rewritten, so it cannot become a live link without passing the checks.
  - The report and `lib/export/paths.ts` compare case-insensitively, so the report can list a loop that the tree does not show as one.
  - Re-picking the same topic over such a link reports success without writing (follows from AC9a). Choosing "No Parent", saving, then picking the parent repairs it.
- Concurrent updates can still create a loop (stated non-goal).
- Deploy order: with `JAVA_API_TOPICS` on, ship the Java build before Next.
- Jest mocks Mongo and JUnit mocks the repository; queries were not run against a real database.
