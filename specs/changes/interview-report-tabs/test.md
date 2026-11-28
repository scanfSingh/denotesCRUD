# Test Plan: interview-report-tabs

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Two tabs, one visible panel | `getByRole("tablist")` contains tabs named "Interview" and "Report"; exactly one `tabpanel` is accessible (inactive panel hidden) | app/mock-interview/__tests__/page.test.tsx | interview-actions, ProtectedRoute, Navigation, AudioRecorder, FeatureFlagsProvider, fetch |
| 2 | Interview tab default shows setup form only | On render, "Interview" tab has `aria-selected=true`; setup form fields and "Start interview" button are visible; "Past interviews" and "Your learning plan" are not accessible | app/mock-interview/__tests__/page.test.tsx | same as above; getMyInterviewSessions returns sessions, getLearningInsights returns insights |
| 3 | Report tab shows past interviews and learning plan | Click "Report": past interview rows and learning plan visible; setup form not accessible; with no sessions, the "Your first mock interview" empty state shows | app/mock-interview/__tests__/page.test.tsx | same as above |
| 4 | Auto-switch to Report with feedback on finish | After submitting the final answer (result.done), "End interview" confirm, and timer expiry (fake timers), the "Report" tab is selected and shows score, summary, strengths, improvements; "Time's up" shown for auto end | app/mock-interview/__tests__/page.test.tsx | submitInterviewAnswer / endInterviewEarly mocks, jest fake timers |
| 5 | Past interview detail inside Report tab | Click a completed session in Report tab: transcript and score appear in Report tab; click "Back": list is shown and Report tab still selected | app/mock-interview/__tests__/page.test.tsx | getMyInterviewDetail mock |
| 6 | Start another interview returns to Interview tab | From feedback, click "Start another interview": "Interview" tab selected and setup form visible | app/mock-interview/__tests__/page.test.tsx | same as above |
| 7 | Tab switch preserves live interview state | Start interview, type text in the answer box, switch to Report then back: conversation, typed text, countdown still present; with fake timers, countdown continues to decrease while Report tab is shown and auto-end fires | app/mock-interview/__tests__/page.test.tsx | fetch start mock, fake timers |
| 8 | Notices on Interview tab after no-answer end | endInterviewEarly returns `noAnswers: true`: Interview tab selected, notice text visible | app/mock-interview/__tests__/page.test.tsx | endInterviewEarly mock |
| 9 | Keyboard navigation and ARIA | ArrowRight/ArrowLeft move focus and selection between tabs; Home/End jump; `aria-selected` toggles; each tab's `aria-controls` matches its panel id and the panel's `aria-labelledby` matches the tab id | app/components/__tests__/Tabs.test.tsx | none |
| 10 | Existing behaviour unchanged | Existing page tests (setup form labels, start flow, video panel, disabled-flag fallback) still pass after adjusting for tab selection | app/mock-interview/__tests__/page.test.tsx, page.video.test.tsx | existing mocks |

## Notes
- Tab styling (active underline/colour) is purely visual and not unit-testable; the reviewer should record it as an explicit gap and check `aria-selected` instead.
- Because inactive panels stay mounted with `hidden`, assert visibility with role queries (`getByRole` ignores hidden content) or `toBeVisible()` rather than `getByText` alone.
- Use `userEvent` with `jest.useFakeTimers({ advanceTimers: true })` or `act` + `jest.advanceTimersByTime` for countdown cases.
