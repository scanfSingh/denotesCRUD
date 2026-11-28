# Design: interview-report-tabs

## Approach
Add a small, reusable, accessible tabs component and use it in the mock interview page to split content into two panels. Interview-taking content (setup form, live interview) goes in the "Interview" panel; results content (feedback, past interviews, detail/transcript, learning plan) goes in the "Report" panel. All state stays in `MockInterviewPage` (already a client component), so nothing is lost on tab switch. Add one `activeTab` state (`"interview" | "report"`).

The existing `phase` machine is kept, with a mapping to tabs: `setup` and `interview` render in the Interview panel; `feedback` and `detail` render in the Report panel. A "report list" view (past interviews + learning plan) is shown in the Report panel when phase is not `feedback`/`detail`. Phase transitions also set the tab: entering `feedback` or `detail` sets `activeTab = "report"`; `resetToSetup` (Start another interview, Back) sets the appropriate tab (Start another interview -> "interview"; Back from detail -> "report"; no-answers end -> "interview"). Because `phase` can be `interview` while the user views the Report tab, the Report panel in that case shows the list view (not feedback).

To keep the live interview intact while viewing the Report tab (audio recorder, scroll position, textarea), both panels are always rendered and the inactive one uses the `hidden` attribute rather than being unmounted. The countdown/auto-end effect depends only on `phase` and `deadline`, so it is unaffected by tab choice.

The inline `resetToSetup` currently serves "Back" and "Start another interview"; give it an optional target tab argument (default `"interview"`) and have "Back" pass `"report"`.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| app/components/Tabs.tsx | add | Generic accessible tabs: `role=tablist/tab/tabpanel`, `aria-selected`, `aria-controls`, `aria-labelledby`, roving tabindex, ArrowLeft/ArrowRight/Home/End. Controlled (`value`, `onValueChange`), panels rendered always with `hidden` on inactive. Client component. |
| app/mock-interview/page.tsx | modify | Add `activeTab` state; wrap content in Tabs; move past interviews and learning plan from the setup phase into the Report panel; set tab on phase changes; `resetToSetup(targetTab)`. |
| app/mock-interview/__tests__/page.test.tsx | modify | Update tests that look for past interviews / learning plan / feedback on the setup screen to select the Report tab first or rely on auto-switch. |
| app/mock-interview/__tests__/page.video.test.tsx | modify | Only if affected by panel changes (verify). |
| app/components/__tests__/Tabs.test.tsx | add | Unit tests for the Tabs component. |
| MOCK_INTERVIEW_SETUP.md | modify | Short note describing the Interview/Report tabs (optional doc touch). |

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| (none new or changed) | n/a | n/a | n/a |

Existing calls from the page (`getMyInterviewSessions`, `getLearningInsights`, `getMyInterviewDetail`, `submitInterviewAnswer`, `endInterviewEarly`, `generateMyLearningInsights`, `/api/interview/resume`, `/api/interview/start`) are unchanged. Data loading effects stay in the page so the Report tab has data when selected.

## UI
- `Tabs` is a client component (`"use client"`), styled with existing Tailwind slate/purple classes to match the page (active tab purple underline/pill, inactive slate). Props roughly: `tabs: { id: string; label: string }[]`, `value`, `onValueChange`, and panel content supplied per id (e.g. children render function or a `panels` record). Ids derived via `useId` prefix to link tab and panel.
- Page header ("Mock interview" title and description) stays above the tabs.
- Interview panel: "Time's up"/notice banner + setup form (phase `setup`), or the live interview card (phase `interview`). Note: when phase is `feedback` or `detail` the Interview panel shows the setup form so the tab is never empty, but the notice banner is only shown for `setup`.
- Report panel: feedback card (phase `feedback`), detail card (phase `detail`), otherwise "Your first mock interview" empty state / "Past interviews" list / "Your learning plan" (content moved unchanged from the setup phase).
- Optional: show a small indicator on the Interview tab (e.g. a dot) while an interview is in progress and the Report tab is active. Not required.
- Server vs client: the page remains a client component (already is).

## Feature Flag / Env
None. Behaviour stays under the existing `interview.enabled` flag (`lib/featureFlags.ts`, `NEXT_PUBLIC_FF_NAV_INTERVIEW` for the nav link). No new env vars.
