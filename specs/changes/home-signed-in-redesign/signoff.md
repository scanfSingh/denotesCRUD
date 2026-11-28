# Signoff: home-signed-in-redesign

Generated: 2026-11-28 (re-review after Open tasks change)
Branch: feature/home-signed-in-redesign

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | OK | Only the final "tsc, npm test, build" task is unticked; it is covered by Gates 5 and 6, which pass. |
| 2 Spec conformance | OK | No dangling imports. RagChatMainStage.tsx is deleted with no importers. No new actions or routes. Files match design. |
| 3 Acceptance criteria | OK | See below. One note on the Open tasks row (Known issues). |
| 4 Safety and hygiene | OK | No dangerouslySetInnerHTML, console.log or TODO in the changed code. No env changes. No text-slate-500 on the signed-in dashboard. The remaining text-slate-500 hits are in the guest page, which this change does not restyle. |
| 5 Jest | OK | 78 suites, 675 tests passed (re-run after final edit). |
| 6 tsc and build | OK | tsc --noEmit exit 0. npm run build exit 0. |

## Acceptance Criteria
- [x] No assistant on "/" (signed-in or guest); widget hidden on "/" and shown elsewhere. Code: app/components/RagChatWidget.tsx (pathname "/" returns null). Tests: app/components/__tests__/RagChatWidget.test.tsx, app/__tests__/home-page.test.tsx.
- [x] Greeting row, date and quick-create hrefs with flag gating: app/components/home/GreetingRow.tsx. Tests: GreetingRow.test.tsx.
- [x] Four stat tiles with links, flag gating, and "-" on failure: app/components/home/StatTiles.tsx. Data: lib/home/summary.ts (taskSummary, sharedSummary de-dup and distinct sharers, interviewAverage). Hook: useHomeData.ts (per-source status, flag-skipped sources not fetched).
- [x] Continue list (5 most recent, buildTopicsHref, states): ContinueList.tsx.
- [x] Shared with you (3 cards, plain-text excerpt via stripHtml, links to /shared-topics, empty and error states): SharedWithYou.tsx.
- [x] Open tasks (max 4, labelled checkboxes, ticked tasks stay visible and checked, de-emphasised (OpenTasksCard.tsx:50,111); toggleTask(id, was) at :42 (untick reopens with true); counts update via setTasks :31; revert + alert :45-46; no "All caught up" after ticking last task; "+ N more"): OpenTasksCard.tsx.
- [x] Interview progress compact card, gating and deep links kept: InterviewProgressWidget.tsx. TrendChart takes an optional className, and its aria-label now includes the values. The ProgressPanel call site is unchanged and its tests pass.
- [x] Old columns removed. RagChatMainStage deleted. RAG actions, flag and API untouched (comments only).
- [x] Accessibility: heading-labelled sections, real links, labelled checkboxes, min-h-11 targets, and dark-on-slate-300/400 text.
- [x] tsc, Jest and build pass.

## Known issues
- Open tasks: resolved. Ticked tasks stay visible and checked until the page is left or refreshed, matching criterion 12. The test.md note is rewritten (line 52) and is no longer stale. Covered by OpenTasksCard.test.tsx.
- Visual fidelity to the mockups, 1360px max-width, 44px targets and per-theme contrast cannot be tested in jsdom. They were reviewed by reading the code only, not in a browser.
