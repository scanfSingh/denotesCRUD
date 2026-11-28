# Tasks: interview-report-tabs

## Implementation Checklist
- [x] Create `app/components/Tabs.tsx`: controlled accessible tabs component (tablist/tab/tabpanel roles, aria-selected, aria-controls/aria-labelledby, roving tabindex, ArrowLeft/ArrowRight/Home/End, inactive panels rendered with `hidden`).
- [x] In `app/mock-interview/page.tsx`, add `activeTab` state (`"interview" | "report"`, default `"interview"`) and render the page body inside `Tabs` with tabs "Interview" and "Report".
- [x] Move the "Past interviews" list, "Your first mock interview" empty state and "Your learning plan" block out of the `setup` phase into the Report panel (content unchanged).
- [x] Move the `feedback` and `detail` phase cards into the Report panel; show the list view in the Report panel when phase is `setup` or `interview`.
- [x] Keep the setup form and `interview` phase card in the Interview panel; keep the Time's up / notice banner on the setup form.
- [x] Set `activeTab` to `"report"` when entering `feedback` (in `submitAnswer`, `handleEnd`) and `detail` (in `openDetail`).
- [x] Give `resetToSetup` an optional target tab parameter (default `"interview"`); "Back" in detail passes `"report"`; no-answers end uses `"interview"`.
- [x] Verify the countdown/auto-end effect and the answer/scroll/recorder state are unaffected when the Report tab is shown during a live interview.
- [x] Add `app/components/__tests__/Tabs.test.tsx` per test.md.
- [x] Update `app/mock-interview/__tests__/page.test.tsx` (and `page.video.test.tsx` if needed) for the new structure and add tab tests per test.md.
- [x] Add a short note about the Interview/Report tabs to `MOCK_INTERVIEW_SETUP.md`.
- [x] Run `npx tsc --noEmit` and `npm test`.

## Notes
- Order: Tabs component -> page restructure -> tests -> docs.
- Do not unmount the Interview panel when the Report tab is active (use `hidden`), otherwise AudioRecorder state is lost.
- Because both panels stay mounted, tests should query by role (hidden elements are excluded from `getByRole`) or select the tab first.
- Existing tests that click past interviews or read the learning plan from the setup screen must select the Report tab first.
