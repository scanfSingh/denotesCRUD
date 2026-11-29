# Tasks: job-ready-verdict-graph

## Implementation Checklist
- [x] Add `interview.jobReadyVerdict` flag (default on) with doc comment to `lib/featureFlags.ts`.
- [x] Add `isJobReadyVerdictEnabled()` to `lib/jobReady/gates.ts`.
- [x] Create `lib/interview/jobReadyVerdict.ts` with `JOB_READY_THRESHOLD`, `JOB_READY_WINDOW` and `computeJobReadyVerdict(trend)` (filter 1-10, sort by completedAt, last 5, unrounded compare via sum, floored display average, ceil gap, `needed`).
- [x] Add `buildVerdictAriaLabel(verdict)` and `formatVerdictSummary(verdict)` (text lines) to `lib/interview/jobReadyVerdict.ts`.
- [x] Create `app/components/JobReadyVerdict.tsx`: badge with icon + text for the three statuses.
- [x] In `JobReadyVerdict.tsx`: inline-SVG bar chart with threshold line at 8, average line, value labels, placeholder slots, `role="img"` and aria-label.
- [x] In `JobReadyVerdict.tsx`: `sr-only` data table, loading skeleton, error state with Retry.
- [x] Render `JobReadyVerdict` as the first section of `app/mock-interview/ProgressPanel.tsx` behind the flag (also for empty trend with `hasAnswerData`).
- [x] Add optional `verdict` prop to `app/components/home/ReadinessSummary.tsx` and render the verdict above the CV tiles (also when `hasInterviewData` is false).
- [x] Forward the `verdict` prop through `app/components/home/JobReadyCard.tsx`.
- [x] Add `verdictElsewhere` prop to `app/components/InterviewProgressWidget.tsx`: remove sparkline when the flag is on; render the verdict itself when not `verdictElsewhere` and interviews exist.
- [x] Wire `app/components/home/SignedInHome.tsx`: compute `verdictOn`, pass `interview` source to `JobReadyCard`, pass `verdictElsewhere={summaryShown}` to the widget.
- [x] Confirm `useHomeData` fetches `interview` whenever `verdictOn` (no change expected).
- [x] Document the flag in `FEATURE_FLAGS.md`.
- [x] Add a "Job ready verdict" paragraph to `MOCK_INTERVIEW_SETUP.md` (rule, constant, no env var).
- [x] Write unit tests for `lib/interview/jobReadyVerdict.ts` (`lib/interview/__tests__/jobReadyVerdict.test.ts`).
- [x] Extend `lib/jobReady/__tests__/gates.test.ts`.
- [x] Write `app/components/__tests__/JobReadyVerdict.test.tsx`.
- [x] Extend ProgressPanel, ReadinessSummary, InterviewProgressWidget and SignedInHome.jobready tests per test.md.

## Notes
- Order: flag and gate -> pure helper -> component -> Progress tab -> home (ReadinessSummary, JobReadyCard, widget, SignedInHome) -> docs. Tests alongside each step.
- `ReadinessSummary`'s existing "Average" tile (per-CV-topic mean) differs from the verdict average; keep the verdict heading explicit ("Average of your last 5 interviews") so the two are not confused.
- Existing tests mock `@/lib/featureFlags` and `useFeatureFlags`; add `jobReadyVerdict: true` to those mocks (or tests of the flag-off path) so current tests keep their meaning.
- `TrendChart` is not modified. Its tests stay green.
- Verdict must show on home exactly once: either in `ReadinessSummary` or in the widget, never both.
