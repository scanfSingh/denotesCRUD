# Design: job-ready-verdict-graph

## Approach
A pure helper `computeJobReadyVerdict(trend)` in `lib/interview/jobReadyVerdict.ts` takes `ProgressView["trend"]` and returns the verdict. A presentational client component `JobReadyVerdict` renders badge, text, inline-SVG bar chart and a hidden data table from that result. Both placements feed it the trend they already load; no new data fetch.

"Completed interview" is the existing trend definition: `aggregateProgress` already keeps only scores 1-10 sorted by `completedAt`, and the store only returns completed sessions with feedback. The helper does not re-derive this from sessions; it defensively re-filters (finite, 1-10) and re-sorts by `completedAt` ascending so it is correct for any trend input, then takes `slice(-5)`. Fallback-0 and no-feedback sessions are therefore excluded consistently. `getCompletedSessionScores` returns the newest 50, which is more than enough for a window of 5.

### Verdict helper
```ts
export const JOB_READY_THRESHOLD = 8;   // average score out of 10
export const JOB_READY_WINDOW = 5;      // last N completed interviews

export interface JobReadyVerdict {
  status: "ready" | "not-ready" | "insufficient";
  lastFive: TrendPoint[];     // up to 5, oldest -> newest
  count: number;              // lastFive.length
  average: number | null;     // UNROUNDED mean of lastFive; null when count === 0
  displayAverage: string | null; // 1 decimal, floored (see Rounding)
  threshold: 8;
  needed: number;             // interviews still to complete (5 - count) when insufficient, else 0
  gap: number | null;         // points of average still missing, ceil to 0.1; 0 when ready; null when insufficient
}
```
Status: `count < 5` -> `insufficient`; else `average >= 8` -> `ready`, otherwise `not-ready`. Exact compare on the unrounded mean; floating point: compute `sum >= threshold * 5` on the integer-ish sum, not on `sum / 5`, to avoid float surprises (e.g. 40 >= 40).

### Decisions (recorded)
1. **Threshold is a code constant, not an env var.** `INTERVIEW_WEAK_SCORE_THRESHOLD` is read server-side (`interviewConfig`); this verdict is computed in client components, and a server-only env would not reach them while a `NEXT_PUBLIC_` one would be baked at build time. The user fixed the rule at 8 and "last 5", and two deployments showing different verdicts for the same user is worse than the flexibility. One exported constant (`JOB_READY_THRESHOLD`, `JOB_READY_WINDOW`) is the single place to change it. Default 8 either way.
2. **Rounding.** Compare unrounded. Display the average floored to 1 decimal (`Math.floor(avg * 10) / 10`), so a displayed 8.0 or higher always means ready and a not-ready average can never read "8.0". The gap is rounded up to 0.1 (`Math.ceil`), so "need 8.0" with a gap of at least 0.1 is always consistent: displayed average + gap >= 8.0. Scores are integers by prompt, so the mean of 5 is a multiple of 0.2 and 7.96 cannot occur in practice; the flooring is defensive and unit-tested with fractional inputs (7.99 not-ready shows "7.9", 8.01 ready shows "8.0").
3. **Fewer than 5 = insufficient**, even if the average of those is high. Scores so far are still drawn.
4. **No-CV home.** The verdict is interview-based, so it must not depend on the CV. The readiness card only exists after CV topics are done, so: on home the verdict is rendered in exactly one place. If `ReadinessSummary` is shown, it holds the verdict. Otherwise `InterviewProgressWidget` renders it (replacing its sparkline). If the widget is also off (`interview.homeProgress` false) and there is no readiness card, home shows no verdict (the Progress tab still does). This avoids two trend charts on home and avoids a third new card.
5. **Home sparkline.** When `interview.jobReadyVerdict` is on, `InterviewProgressWidget` stops drawing the `TrendChart` sparkline (the verdict graph shows the same last scores); it keeps the big "Latest" number. With the flag off the widget is unchanged.
6. **Chart.** New inline-SVG bar chart inside the component rather than extending `TrendChart` (a 1-10 line sparkline with no axes/labels). `TrendChart` stays as-is for the Score trend and (flag-off) widget.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/interview/jobReadyVerdict.ts | create | `JOB_READY_THRESHOLD`, `JOB_READY_WINDOW`, `computeJobReadyVerdict`, `buildVerdictAriaLabel`, `formatVerdictAverage`. Pure, no I/O. |
| lib/featureFlags.ts | modify | Add `interview.jobReadyVerdict` (`NEXT_PUBLIC_FF_INTERVIEW_JOB_READY_VERDICT !== "false"`). Auto-listed in the admin dashboard via `listToggleableFlags`. |
| lib/jobReady/gates.ts | modify | Add `isJobReadyVerdictEnabled()` = flag && `interview.enabled` && `interview.progressTracking` (for server-side/non-hook use and tests). |
| app/components/JobReadyVerdict.tsx | create | Presentational client component: props `{ status: "loading" \| "ready" \| "error"; trend: TrendPoint[]; onRetry?: () => void; headingLevel?: "h2" \| "h3"; id }`. Badge, summary text, SVG chart, `sr-only` table, skeleton, error. |
| app/mock-interview/ProgressPanel.tsx | modify | When flag on (via `useFeatureFlags`), render `<JobReadyVerdict status="ready" trend={view.trend}/>` as the first section, above "Score trend". Loading/error/empty already handled by the panel; when `trend` is empty but `hasAnswerData`, the verdict shows the 0 of 5 state. |
| app/components/home/ReadinessSummary.tsx | modify | New optional prop `verdict?: { status: SourceStatus; trend: TrendPoint[]; reload: () => void }`; renders `<JobReadyVerdict>` under the intro line, above the CV-topic tiles. |
| app/components/home/JobReadyCard.tsx | modify | Accept and forward `verdict` prop to `ReadinessSummary`. |
| app/components/home/SignedInHome.tsx | modify | Compute `verdictOn` from flags; pass `interview` source (status, trend, reload) to `JobReadyCard` as `verdict`; pass `verdictElsewhere={summaryShown}` to the widget. |
| app/components/home/useHomeData.ts | modify (only if needed) | `interview` source already returns `{status, data: trend, reload}`; the fetch must run when `verdictOn` too (it already does with `interviewOn && progressTracking`). No change expected. |
| app/components/InterviewProgressWidget.tsx | modify | New prop `verdictElsewhere`. With the flag on: drop the sparkline; when not `verdictElsewhere` and there is at least one interview, render `<JobReadyVerdict>` from its own `progress.trend`. Empty state unchanged ("No interviews completed yet"). |
| FEATURE_FLAGS.md | modify | Document the flag, default, dependencies. |
| MOCK_INTERVIEW_SETUP.md | modify | Short "Job ready verdict" paragraph: rule, window, threshold constant, no env var. |
| lib/interview/__tests__/jobReadyVerdict.test.ts | create | See test.md. |
| lib/jobReady/__tests__/gates.test.ts | modify | Cover `isJobReadyVerdictEnabled`. |
| app/components/__tests__/JobReadyVerdict.test.tsx | create | Component states and aria-label. |
| app/mock-interview/__tests__/ProgressPanel.test.tsx | modify | Verdict first block; flag on/off. |
| app/components/home/__tests__/ReadinessSummary.test.tsx | modify | Verdict states inside the card. |
| app/components/__tests__/InterviewProgressWidget.test.tsx | modify | Sparkline gone with flag on; verdict when no summary; flag off unchanged. |
| app/components/home/__tests__/SignedInHome.jobready.test.tsx | modify | Exactly one verdict on home in each configuration. |

## Data Model
None. Reuses `ProgressView.trend` (`TrendPoint`: `sessionId`, `role`, `difficulty`, `score`, `completedAt`).

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getMyInterviewProgress` (existing, `app/interview-progress-actions.ts`) | yes (`getCurrentUserId`), unchanged | none | `ProgressView` (`trend` used) - no change |

No new actions. The verdict is derived on the client from the trend, so it always agrees with the trend the same view shows.

## UI
Client component `app/components/JobReadyVerdict.tsx` (needs hooks only for none; can be a plain component, but is imported by client parents, so mark `"use client"` for consistency with the home components).

Layout (dark, matches existing cards: inside the host card, no extra outer card on home; on the Progress tab it is wrapped in the same `rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5` section as its siblings):
- Heading "Job ready check" (h2 on the Progress tab, h3 inside the home card) with caption "Average of your last 5 interviews".
- Badge row:
  - ready: check-circle icon + "Job ready", `bg-emerald-950 text-emerald-200` with `border border-emerald-400`.
  - not-ready: arrow-up/target icon + "Not job ready yet", `bg-amber-950 text-amber-200` with `border border-amber-400`.
  - insufficient: clock/dots icon + "No verdict yet", `bg-slate-800 text-slate-200` with `border border-slate-500`.
  - Icons are `aria-hidden`; the text carries the meaning.
- Summary line (text-sm, `text-slate-200`): ready "Average 8.4 across your last 5 interviews."; not ready "Average 7.2, need 8.0 (0.8 to go)."; insufficient "Complete 5 interviews to get your verdict (2 of 5 done)."
- Chart: inline SVG, `viewBox` ~ 280x120, `role="img"`, `aria-label` from `buildVerdictAriaLabel`. Y scale 0-10. Five slots; bars for the scores present (insufficient: remaining slots drawn as faint dashed outline placeholders). Bar fill solid: >= 8 `fill-emerald-400`, below `fill-amber-400`, each with its score printed above the bar (`fill-slate-100`). Threshold: dashed horizontal line at y(8) with label "8 to be job ready" (`fill-slate-200`). Average (only with 5 scores): solid indigo line (`stroke-indigo-300`) with label "Avg 7.2" at the right edge. Colour is never the only signal: value labels, line labels and the badge text all carry it.
- Hidden data table (`<table className="sr-only">` with caption "Last 5 interview scores": date, role, score) so screen reader users get the data; the SVG label gives the summary.
- Loading: skeleton (`aria-busy`, `data-testid="verdict-skeleton"`, `sr-only` "Loading your job ready check"), `animate-pulse motion-reduce:animate-none`.
- Error (home only; `status="error"`): `role="alert"` "Couldn't load your job ready check." + Retry button (`min-h-11`, same style as `ReadinessSummary`).
- Empty (0 interviews): insufficient state with "0 of 5 done" and five placeholder slots.

aria-label format (from `buildVerdictAriaLabel`):
- ready/not-ready: `Last 5 interview scores, oldest to newest: 7, 8, 9, 8, 7. Average 7.8. Needed 8 to be job ready. Verdict: not job ready yet.`
- insufficient: `Interview scores so far: 7, 9. 2 of 5 interviews done. Complete 5 interviews to get your verdict.` (0 done: `No interviews yet. 0 of 5 ...`)

Styling guardrails: solid colours only (no opacity-stacked text), min contrast on `bg-slate-900` / near-black; no `text-slate-500` on dark; text uses `text-slate-200`/`-300` or white. Both host surfaces are dark-only, so no `dark:` pairs are required; if the component were ever used on a light surface the colours would need `dark:` pairs (note in a code comment). `motion-reduce` on any animation.

## Feature Flag / Env
- Flag `interview.jobReadyVerdict`, env `NEXT_PUBLIC_FF_INTERVIEW_JOB_READY_VERDICT`, default on (`!== "false"`). Effective only with `interview.enabled` and `interview.progressTracking`; client placements check all three via `useFeatureFlags()`; `isJobReadyVerdictEnabled()` in `lib/jobReady/gates.ts` mirrors it. Documented in FEATURE_FLAGS.md.
- No new env vars (threshold is a constant by decision 1).
