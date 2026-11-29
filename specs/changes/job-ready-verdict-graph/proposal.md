# Proposal: job-ready-verdict-graph

## Problem Statement
Users practise mock interviews and see scores, a trend line and a per-topic breakdown, but nothing tells them the thing they care about: "am I job ready yet?". They have to read the numbers and judge for themselves. We want a clear verdict, backed by a small graph, based on a fixed rule.

## The rule (fixed by the user)
- Job READY when the AVERAGE score of the LAST 5 completed interviews is >= 8.0 (scores are out of 10; exactly 8.0 counts as ready).
- Fewer than 5 completed interviews: no verdict. Show the scores so far and "Complete 5 interviews to get your verdict (X of 5 done)".
- "Completed interview" means exactly what the existing score trend counts: a completed session with feedback and a score of 1-10. Early-end fallback sessions (score 0) and sessions ended without answers (no feedback) are not counted. Order is by completion date.

## Goals
- A graph of the last 5 interview scores with a threshold line at 8 and an average marker.
- A clear verdict badge ("Job ready" / "Not job ready yet") that does not rely on colour alone, with the gap ("Average 7.2, need 8.0").
- Shown in two places: the home "How job-ready am I?" readiness card, and the top of the Mock interview Progress tab.
- Loading, error, empty and insufficient states.
- Behind a default-on feature flag.

## Non-Goals
- New collections, new server actions or new chart dependencies.
- Changing how interviews are scored or the per-topic / per-CV-skill readiness numbers.
- Per-role or per-difficulty verdicts; weighting recent interviews more.
- Making the threshold or the window of 5 user- or env-configurable (see design).
- A mockup or visual redesign: match the current dark style.
- Notifications, sharing, or persisting a "ready" history.

## Acceptance Criteria
- [ ] With 5 or more completed interviews whose last 5 scores average >= 8.0 (8.0 exactly included), a "Job ready" badge with a check icon and text is shown; with an average below 8.0 a "Not job ready yet" badge with a distinct icon and text is shown.
- [ ] Only the 5 most recent completed interviews (by completion date) are used when the user has more; older ones do not affect the verdict or the graph.
- [ ] Early-end fallback sessions (score 0) and sessions without feedback are ignored when picking the last 5.
- [ ] The comparison uses the unrounded average. The average is shown to 1 decimal and is never displayed as "8.0" (or higher) while the verdict is "not ready"; averages of 7.99 / 8.00 / 8.01 give not-ready / ready / ready.
- [ ] With fewer than 5 completed interviews, no ready/not-ready badge is shown; the scores so far are drawn and the text "Complete 5 interviews to get your verdict (X of 5 done)" is shown, X being 0 to 4.
- [ ] The graph shows one bar per score of the last 5, a horizontal line at 8 labelled "8 to be job ready", and an average line/marker (when there are 5 scores).
- [ ] When not ready, the text states the gap, e.g. "Average 7.2, need 8.0".
- [ ] The SVG has `role="img"` and an `aria-label` listing the scores (oldest to newest), the average, the threshold and the verdict (or the "X of 5" progress when insufficient). The scores are also available as text (visually hidden table or list).
- [ ] The verdict is conveyed by text and icon, not by colour alone; text/background colours are solid, readable on the dark surface (no `text-slate-500` on dark).
- [ ] Home: the verdict appears inside the "How job-ready am I?" card (once CV topics are done), without a second trend chart on home (the Interview progress widget no longer draws its sparkline when the verdict flag is on).
- [ ] Home, no CV or CV topics not done: the verdict still appears, in the Interview progress widget, once the user has opened it (flags permitting); it is not tied to the CV.
- [ ] Mock interview > Progress tab: the verdict card is the first block, above "Score trend".
- [ ] Both placements show a loading skeleton while data loads, an inline error with Retry on home when interview data fails, and the insufficient state (0 of 5 included) when there are no interviews.
- [ ] A new flag `interview.jobReadyVerdict` (env `NEXT_PUBLIC_FF_INTERVIEW_JOB_READY_VERDICT`, default on, `"false"` disables) exists, requires `interview.enabled` and `interview.progressTracking`, and is documented in FEATURE_FLAGS.md. With it off, home and the Progress tab look exactly as before (including the home sparkline).
- [ ] No new collections, no new server actions; data comes from the existing `getMyInterviewProgress` trend.

## Background
- `aggregateProgress` (`lib/interview/progress.ts`) builds `ProgressView.trend`: sessions with a finite score from 1 to 10, sorted ascending by `completedAt`. This already drops score-0 fallback sessions.
- `getCompletedSessionScores` (`lib/interview/store.ts`) reads sessions with `status: "completed"` and `feedback` present (sessions ended without answers have no feedback), newest first, limit 50.
- `getMyInterviewProgress` (`app/interview-progress-actions.ts`) returns `ProgressView`; empty view on flag off, no session, or error.
- Progress tab: `app/mock-interview/ProgressPanel.tsx` shows "Score trend" (shared `TrendChart` sparkline + list). Home: `JobReadyCard` done state renders `ReadinessSummary` (CV-topic averages, only after CV topics are done); `InterviewProgressWidget` draws its own sparkline via `TrendChart`; `useHomeData` already exposes `interview` (the trend, with status and reload).
- `ReadinessSummary` "Average" tile is the mean of per-CV-topic answer averages, a different number from the interview-score average used here. The verdict card must label itself clearly ("Last 5 interviews") to avoid confusion.
