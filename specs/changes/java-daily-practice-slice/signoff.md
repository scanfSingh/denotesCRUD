# Signoff: java-daily-practice-slice

Generated: 2026-12-15T14:21:33Z
Branch: feature/java-daily-practice-slice

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | no unticked tasks |
| 2 Spec conformance | pass | no hallucinated imports; design files only; cron, unsubscribe, reminder prefs, components untouched |
| 3 Acceptance criteria | pass | see below |
| 4 Safety and hygiene | pass | all routes behind JWT, every query filtered by userId; no secrets, build output or debug logging committed |
| 5 Jest (root) | pass | 302 suites, 3432 tests |
| 6 tsc and build | pass | tsc 0, npm run build succeeded; ./gradlew clean build BUILD SUCCESSFUL (daemon stopped) |

## Acceptance Criteria
- [x] Switch off leaves behaviour unchanged; existing daily-practice-actions.test.ts not modified by this change — `lib/javaApi/config.ts`, `app/daily-practice-actions.ts:readViaJava`
- [x] Shared vectors asserted by Jest and JUnit, generated from the real TS, not self-generated — `lib/dailyPractice/__tests__/vectors.test.ts`, `QuestionPickerVectorsTest.java`, `StreaksAndDaysVectorsTest.java`
- [x] open: single upsert with $setOnInsert, both duplicate-key exception types handled — `MongoDailyPracticeRepository.assignDay`
- [x] complete: atomic assigned to completed, only the winner writes the streak; never falls back once sent — `DailyPracticeService.complete`, `app/daily-practice-actions.ts` (only JavaApiNotSent falls through)
- [x] Cross-slice reads (topics, interviewSessions) read-only and userId scoped — `MongoDailyPracticeRepository.cvTopicTitles/topicTitles/latestRole`
- [x] 401 without valid token — `JwtSecurityTest.dailyPracticeRoutesRequireValidToken`
- [x] Answer not logged — `LogRedactionTest.dailyPracticeAnswerIsNotLogged`, Jest "never logs the answer"
- [x] getHomeDashboard dailyPractice section equal in both modes — `daily-practice-actions.java.test.ts`
- [x] Docs name the switch only — FEATURE_FLAGS.md, QUICK_START.md, SKILL.md

## Known issues
- Real Atlas unique-index race and real network timeouts are covered only by mocks (declared gap in test.md); owner should smoke-test both modes on staging.
- The branch's diff against `main` includes earlier slices (main is behind); this review scoped to the changes since spec commit 403cafc.
