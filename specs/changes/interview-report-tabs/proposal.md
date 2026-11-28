# Proposal: interview-report-tabs

## Problem Statement
The mock interview page (`app/mock-interview/page.tsx`) is one long, single-column screen that mixes two different jobs: running an interview (setup form and live chat) and reviewing results (feedback, past interviews, transcripts, learning plan). On the setup screen the form is followed by past interviews and the learning plan, so results are buried below the fold. After an interview ends, the feedback replaces the whole view. Users want the interview and the report separated into tab panels.

## Goals
- Split the page into two tab panels: "Interview" and "Report".
- The Interview tab holds everything needed to take an interview (setup form, live interview).
- The Report tab holds everything about results (post-interview feedback, past interviews list with detail and transcript view, learning plan).
- Tabs are accessible (WAI-ARIA tabs pattern, keyboard operable).
- Switching tabs never loses in-progress interview state (timer, typed answer, conversation, camera/voice).

## Non-Goals
- No changes to server actions, API routes, Mongo data, or the interview/feedback generation logic.
- No new routes or URL-synced tabs (no `?tab=` query param, no sub-pages).
- No new feature flag: this restructures UI inside the existing `interview.enabled` flag.
- No visual redesign of the setup form, chat, feedback, or learning plan content themselves.
- No new tab library dependency.

## Acceptance Criteria
- [ ] The mock interview page shows a tab list with two tabs labelled "Interview" and "Report" (role `tablist`, each `role="tab"`), and exactly one tab panel (`role="tabpanel"`) visible at a time.
- [ ] On first load the "Interview" tab is selected and shows the setup form (resume, target role, skills, difficulty, duration, Start interview button). The past interviews list and learning plan are not visible there.
- [ ] Selecting the "Report" tab shows the past interviews list and the learning plan (or the existing empty-state messages when there are no past interviews) and hides the setup form.
- [ ] After an interview finishes (answer submission completes it, "End interview" is confirmed, or time runs out), the page automatically switches to the "Report" tab and shows the interview feedback (score, summary, strengths, improvements, "Time's up" notice when applicable, "Update my learning plan" button).
- [ ] Clicking a completed past interview in the Report tab opens its detail (score, feedback, transcript) inside the Report tab, and the "Back" button returns to the Report tab's list.
- [ ] "Start another interview" on the feedback view returns to the setup form and selects the "Interview" tab.
- [ ] While an interview is in progress, switching to the "Report" tab and back preserves the countdown, the conversation, the typed answer, and the answer mode; the countdown keeps running and auto-end still works while the Report tab is shown.
- [ ] The ended-without-answers notice ("The interview ended without any answers...") and "Time's up" notice still appear on the Interview tab setup form after such an end.
- [ ] Tabs support keyboard navigation: ArrowLeft/ArrowRight move between tabs, `aria-selected` reflects the active tab, and each tab is linked to its panel via `aria-controls` / `aria-labelledby`.
- [ ] Existing behaviour is unchanged otherwise: the "isn't enabled" fallback when `interview.enabled` is false, resume handling, video panel, voice, type/speak answer modes.

## Background
`app/mock-interview/page.tsx` is a single `"use client"` component driven by a `phase` state (`"setup" | "interview" | "feedback" | "detail"`). Phases render conditionally inside one `max-w-3xl` container:
- `setup`: start form, then "Past interviews" list (opens `detail` phase via `openDetail`), then "Your learning plan" (insights).
- `interview`: chat with countdown, optional `InterviewVideoPanel`, answer form with type/speak modes.
- `feedback`: shown after completion, with "Update my learning plan" and "Start another interview".
- `detail`: one past interview with feedback and transcript, "Back" button calls `resetToSetup`.

There is no layout.tsx under `app/mock-interview/`. Existing tests live in `app/mock-interview/__tests__/` (`page.test.tsx`, `page.video.test.tsx`, `InterviewVideoPanel.test.tsx`) and some assert on setup-screen content that will move to the Report tab, so they will need updating.
