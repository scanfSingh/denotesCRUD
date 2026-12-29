# Signoff: topic-name-trim-parity

Generated: 2026-12-29T13:48:45Z
Branch: fix/topic-name-trim-parity

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | The last line is gates-only; the reviewer ticked it at the launching agent's request after the gates passed |
| 2 Spec conformance | pass | Diff matches design.md's Impacted Files |
| 3 Acceptance criteria | pass | See below; no existing test removed, skipped or weakened |
| 4 Safety and hygiene | pass | Session checks and sanitiser unchanged; noRawHtmlSinks passes; report only calls `find`; no new env vars |
| 5 Jest | pass | 354 suites, 4200 tests |
| 6 tsc, build, Gradle | pass | `tsc --noEmit` and `npm run build` exit 0; `./gradlew test --rerun-tasks` 230 tests, 0 failures, 0 skipped |

Extra check: `JsWhitespace.is` agrees with JavaScript `trim()` on every BMP code unit (0 mismatches).

## Acceptance Criteria
- [x] AC1 padded title trimmed, Java off and on: `app/actions.ts:943`, `:1006`, `:1180`, `TopicService.java:151`; tests `app/__tests__/topic-actions.trim.test.ts`, `TopicControllerTest.java:55`, `:82`
- [x] AC2 whitespace-only title rejected, nothing written: `app/actions.ts:1002`, `:1176`, `TopicService.java:150`; tests `topic-actions.trim.test.ts` (both paths), `TopicControllerTest.java:63`
- [x] AC3 non-JS whitespace kept: `lib/topics/fields.ts:9`, `TopicService.java:151`; tests `topic-text.json`, `TopicControllerTest.java:71`
- [x] AC4 description trimmed, including after sanitising: `lib/topics/fields.ts:14`, `TopicService.java:159`; tests `lib/topics/__tests__/fields.test.ts`, `topic-actions.trim.test.ts`
- [x] AC5 cap applied after trim: `TopicService.java:159-160`; test `TopicControllerTest.java:93`
- [x] AC6 subjectId: `app/actions.ts:953-954`, `:1018`, `:1223`, `TopicService.java:69`, `:174`; tests `topic-actions.trim.test.ts`, `TopicControllerTest.java:107`, `:122`
- [x] AC7 CV topic canonical and hash matches: `lib/jobReady/cvTopicStore.ts:116`; test `lib/jobReady/__tests__/cvTopicStore.test.ts`
- [x] AC8 read-only report: `scripts/report-untrimmed-topics.js`; test `scripts/__tests__/report-untrimmed-topics.test.ts`
- [x] AC9 shared vectors: `lib/topics/__tests__/fields.test.ts` imports and `TopicTextVectorsTest.java` loads `backend/src/test/resources/vectors/topic-text.json`; both pass

## Known issues
Out of scope by design: the description size cap exists only in Java, and subjects, tasks and notes keep the same trim difference.
