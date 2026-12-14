# Signoff: perf-daily-practice

Generated: 2026-12-14T08:36:35Z
Branch: feature/perf-daily-practice

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | all tasks.md items ticked |
| 2 Spec conformance | pass | files match design.md Impacted Files; no stubs |
| 3 Acceptance criteria | pass | see below; tests assert behaviour; no tests deleted or skipped |
| 4 Safety and hygiene | pass | no secrets, no console.log, no new env vars; loaders keep getCurrentUserId checks |
| 5 Jest | pass | 289 suites, 2938 tests. First run had one timing failure in lib/privacy publicUser perf test (untouched file, load-sensitive); passed alone and on full rerun |
| 6 tsc and build | pass | both exit 0 |

## Acceptance Criteria
- [x] One getHomeDashboard call on mount, no per-section calls — app/components/home/useHomeData.ts (single effect), app/home-actions.ts:46-48
- [x] Daily practice card from dashboard; idle when flag off — app/components/home/DailyPracticeCard.tsx, SignedInHome.tsx; section() skips the loader when not wanted (home-actions.ts:14)
- [x] Widget from dashboard with flag gating — InterviewProgressWidget.tsx sources logic; SignedInHome.tsx request flags; original actions check static flags
- [x] Per-section error isolation — section() allSettled wrapper; widget/card keep error/hide behaviour
- [x] Retry/reload via original actions — useSection.reload fetchers; widget retry reloads errored sources only
- [x] Submit updates card — DailyPracticeCard setData via source.setData
- [x] Auth and flags enforced in loaders — getTodayPractice, getMyInterviewProgress, getMyLearningPlan each check session/flags internally
- [x] Progress runs once — app/home-actions.ts:33
- [x] Day and streak concurrent, titles-only, role-only — app/daily-practice-actions.ts:49; lib/dailyPractice/store.ts listTopicTitles; lib/interview/store.ts getLatestSessionRole
- [x] interviewSessions index — lib/db/indexes.ts:20
- [x] Standalone fallback kept — DailyPracticeCard.tsx and InterviewProgressWidget.tsx:68
- [x] tsc, Jest, build pass

## Known issues
- Measured latency improvement is not unit-testable (recorded gap per test.md).
- publicUser "linear time" perf test is flaky under full-suite CPU load (pre-existing, not touched).
