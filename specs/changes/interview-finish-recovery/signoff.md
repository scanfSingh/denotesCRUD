# Signoff: interview-finish-recovery

Generated: 2026-12-29T19:33:16Z
Branch: feature/interview-finish-recovery (HEAD 9b413cb, base 59b5208)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | A1 to A11, B1 to B7, C1 and C2 ticked, with code in the diff |
| 2 Spec conformance | ✅ | Data model, contracts and UI match design.md, including its recorded deviations. One file is not in the Impacted Files table: `specs/changes/java-common-flag/roadmap.md`, because an existing test requires it to list every server action |
| 3 Acceptance criteria | ✅ | See below. No test skipped; each removed case has a replacement that names the changed behaviour |
| 4 Safety and hygiene | ✅ | All five actions check the session and scope by user; no secrets, debug output or new dependency; the optional flag variable is documented |
| 5 Jest | ✅ | 376 suites, 4820 tests passed in two shards, run by the reviewer on this HEAD |
| 6 tsc and build | ✅ | Both exit 0, run by the reviewer on this HEAD; the build output has `maxDuration: 60` for `/mock-interview` |

End-to-end and database check: 136 of 136 passed on this code, run by the test stage; the reviewer read the log and did not repeat the run. The AI service was a stand-in.

## Acceptance Criteria
Tests are in the `__tests__` folder beside the code, or in `app/__tests__` for the actions.

- [x] 1 Unfinished rows with the feedback button — `app/mock-interview/PastInterviews.tsx:160`, `app/interview-actions.ts:483`; tests `PastInterviews`, `interview-actions.finish`; end-to-end
- [x] 2 Scores the answered questions and opens the report — `lib/interview/finish.ts:103`, `app/interview-actions.ts:415`; tests `finish`, `PastInterviews`; end-to-end
- [x] 3 Close without answers — `lib/interview/store.ts:329`, `app/interview-actions.ts:436`; tests `store.finish`, `interview-actions.finish`, `PastInterviews`; end-to-end
- [x] 4 Limits and attempts — `lib/interview/finish.ts:119`, `lib/interview/store.ts:273`, `lib/ai/budget.ts:193`; tests `finish`, `budget.confirmed`; end-to-end
- [x] 5 Answer saved first, clear next steps — `app/interview-actions.ts:285`, `:251`, `:376`, `app/mock-interview/liveNotice.ts:24`; tests `interview-actions.finish`, `page.recovery`, `liveNotice`; end-to-end
- [x] 6 Failed scoring stores nothing, no default score — `lib/interview/generator.ts:471`, `:485`, `lib/interview/finish.ts:146`; tests `generator.final`, `finish`, `liveNotice`; end-to-end
- [x] 7 One report from two tabs, bounded time — `lib/interview/store.ts:273`, `:307`, `lib/interview/finishConfig.ts:4`, `app/mock-interview/layout.tsx:11`; tests `finish`, `store.finish`, `generator.final`, `layout`, `page.recovery`; end-to-end
- [x] 8 An answer belongs to its question — `lib/interview/store.ts:173`, `:198`, `:237`, `app/interview-actions.ts:142`; tests `store.finish`, `interview-actions.finish`, `page.recovery`; end-to-end
- [x] 9 Older recovered interviews do not count towards "Job ready" — `lib/interview/finish.ts:154`, `lib/interview/jobReadyVerdict.ts:28`, `lib/reportCard/snapshot.ts:69`, `lib/interview/answerScoreStore.ts:35`, `app/reports/interview/[id]/page.tsx:36`; tests `finish`, `practiceExclusion`, `answerScoreStore`, `pages`; end-to-end
- [x] 10 Own interviews only — `lib/interview/store.ts:144`, `app/interview-actions.ts:84`, `:397`, `:421`, `:442`; test `interview-actions.finish`; end-to-end
- [x] 11 Leave question — `app/mock-interview/LeaveGuard.tsx:21`, `app/components/Navigation.tsx:78`; tests `LeaveGuard`, `Navigation`, `page.recovery`; end-to-end. 11c describes browser behaviour and is a manual check in test.md
- [x] F1 Flag — `lib/featureFlags.ts:126`, `lib/admin/flagMeta.ts:70`, `FEATURE_FLAGS.md:101`; test `featureFlags.finishRecovery`; end-to-end
- [x] F2 Flag controls only the row buttons — `app/mock-interview/PastInterviews.tsx:160`; tests `PastInterviews`, `page.recovery`; end-to-end
- [x] F3 No data change when switching — the flag is read only for the row buttons; test `interview-actions.finish`
- [x] T The listed cases are covered by the tests above

## Known issues
- The database check used an in-memory MongoDB stand-in, not a real MongoDB server.
- The Groq backup is covered by Jest only.
- After a code rollback the earlier version ignores `excludedFromVerdict`, so excluded interviews would count while it runs.
