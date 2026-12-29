# Proposal: interview-finish-recovery

## Problem Statement
A job seeker whose interview is interrupted (reload, closed tab, time running out, an AI failure) has their answers saved, but the Report tab only shows "In progress" and they cannot get feedback. Someone who reaches the daily limit mid-interview cannot get a score that day either. The user has done the work and gets nothing back.

## Goals
- Anyone who answered at least one question can get feedback on it, including in interviews that are already stuck, among the 20 most recent interviews.
- Finishing is safe to repeat, retry and do from two tabs.
- Every failure says what was saved and when to try again.

## Non-Goals
- **Continuing an interrupted interview while time remains** ("Continue (N min left)"). It stays possible to add: an unfinished interview is changed only when the user finishes or closes it, its questions, answers and original start time are kept, and the list row has room for a second button.
- Continuing practice interviews, pausing the clock, saving half-typed answers.
- Scoring old interviews automatically, or showing more than the 20 most recent.
- Shorter interviews, per-answer scores in real mode.
- Changing results that are already stored.
- A migration, paid service, dependency or required environment variable.

## User Stories
- **Must** A. As a user whose interview was interrupted, I get feedback on what I answered. (1, 2, 3, 10)
- **Must** B. As a user who reaches a limit or hits an AI failure, I keep my answers and know what to do next. (4, 5, 6)
- **Must** C. As a user with two tabs or a double click, I get one report and lose no answer. (7, 8)
- **Must** D. As a user, I can trust that "Job ready" is not changed by recovered older interviews. (9)
- **Should** E. As a user in an active interview, I am warned before I leave by accident. (11)

## Acceptance Criteria
"Unfinished" means status `in_progress`. N is the number of non-blank saved answers. "Final scoring" is the AI call that produces the report.

### Finding and finishing an interview
- [ ] **1** In the Report tab, "Past interviews", each unfinished interview in the list with N of 1 or more shows "Not finished" and the button "Get feedback on your N answers" ("your 1 answer" when N is 1).
  - 1a It shows after a reload, on another device, after the time has run out, and for interviews started before this release.
  - 1b It shows for real and practice interviews, also when rounds and practice mode is switched off. A practice interview is still stored as practice.
  - 1c The interview open in this page shows "In progress" without the button; it is finished with "End interview". After leaving it, the row is up to date without a reload.
- [ ] **2** The button scores only the answered questions and opens the normal report, with score, summary, strengths, improvements and the report link. The row then shows the score and opens like any other.
  - 2a While time remains, it first asks "Finish this interview? You can't add more answers afterwards." with "Cancel" and "Get feedback". Cancel changes nothing. When time is up it does not ask.
  - 2b While scoring runs, the button is disabled and reads "Preparing your feedback...".
  - 2c It works when the saved CV copy has been removed.
- [ ] **3** An unfinished interview with N of 0 shows "Close interview", with the same confirmation while time remains: "Close this interview? You can't add answers afterwards."
  - 3a Closing makes no AI call, uses no daily limit and stores no score. The user sees "Interview closed. There were no answers, so nothing was scored." and the row reads "Ended - no answers".
  - 3b If an answer was saved meanwhile (another tab), it is not closed. The user sees "This interview now has saved answers. You can get feedback on them." and the row shows the feedback button. If closing fails: "We couldn't close this interview just now. Please try again."

### Limits and failures
- [ ] **4** Final scoring works when the daily limit is reached, whichever way the interview ends: the recovery button, "End interview", time running out, or the last answer. All other interview AI calls still count.
  - 4a Each interview has 3 final-scoring attempts outside the daily limit. They neither check nor use it.
  - 4b An attempt is used when a request is sent to the AI service, **including when the service fails** or returns an unusable reply. One attempt covers the main service and its backup. The attempt is recorded before the request is sent, so a crash still counts. Refusals before any request (monthly cap, not signed in, already finished) use none.
  - 4c After 3 used attempts the interview is **not** lost. Each later try counts as one request in the daily limit. The user sees "We couldn't prepare your feedback after 3 tries. Your N answers are saved. You can try again; each new try counts towards today's mock interview limit."
  - 4d If the daily limit is also reached: "Your N answers are saved. You've reached today's limit for mock interviews. Try again after 00:00 UTC."
  - 4e The monthly cap applies to every attempt. Final scoring uses only a provider confirmed to be under its cap; if spending cannot be checked, no request is sent and 6a applies. Its cost is recorded like any other call.
- [ ] **5** A submitted answer is saved before any limit check or AI call.
  - 5a At the daily limit the answer box is replaced by "Your answer is saved. You've reached today's limit for mock interviews, so there are no more questions today." and the button "Get feedback on your N answers".
  - 5b At the monthly cap the message is "Your answer is saved. AI features are paused for the rest of the month. You can get feedback on your N answers after 1 [month].", without the button. "Back to setup" leaves the page state; the row then offers recovery.
  - 5c If the next question fails for another reason: "Your answer is saved, but the next question didn't arrive." with "Try again" (asks only for the question; the saved answer stays) and "Get feedback on your N answers".
  - 5d A practice "Retry this question" attempt refused by a limit keeps the earlier answer and its feedback, and the new text stays in the box. Daily limit: "Your earlier answer and feedback are kept. You've reached today's limit for mock interviews. Try again after 00:00 UTC." Monthly cap: "Your earlier answer and feedback are kept. AI features are paused for the rest of the month. Try again after 1 [month]."
- [ ] **6** When final scoring does not succeed, all answers stay saved, the interview stays unfinished and nothing is stored as feedback or score.
  - 6a AI failure, unusable reply or spending that cannot be checked: "We couldn't prepare your feedback just now. Your N answers are saved. Please try again in a few minutes."
  - 6b Monthly cap: "Your N answers are saved. AI features are paused for the rest of the month. Try again after 1 [month]."
  - 6c A result is stored only when the reply is a report with a non-empty summary and a score from 1 to 10. There is no default score.
  - 6d A later successful try gives the normal report. Messages never show technical text such as setting or provider names.
  - 6e If the failure happens on the live interview page, the same message shows there, also when the time has run out. "Try again" is offered when trying again can work now (4c, 6a, 7b), not at the daily limit or monthly cap (4d, 6b). When no answer can be added any more, "Back to setup" is offered too.

### Two tabs and repeated clicks
- [ ] **7** Finishing twice, or from two tabs or devices, gives one report and at most one successful final scoring.
  - 7a Finishing a finished interview opens the stored report with no AI call.
  - 7b If scoring is already running elsewhere, no second one starts: "Your feedback is already being prepared. Check the Report tab in a minute." A scoring request is stopped after 60 seconds; a new try is possible after 2 minutes.
  - 7c The first stored result is never overwritten, and answer scores and CV topic feedback are added once. A question that arrives late is not added to a finished interview.
  - 7d The report covers every answer saved when scoring starts. If time runs out while an answer is being sent, that page still opens the resulting report.
- [ ] **8** An answer is saved only to the question it was written for, and only if that question has no saved answer yet. Sending the same text again is safe.
  - 8a Otherwise nothing is overwritten and the text stays in the box: "This interview has moved on, so this answer was not saved. Copy your text if you need it. Continue in the other tab, or reload and get feedback in the Report tab."
  - 8b If the interview is finished: "This interview is already finished, so this answer was not saved. You can open it in the Report tab."
  - 8c While final scoring runs, new answers are not saved: "Your feedback is being prepared, so this answer was not saved." If scoring fails, answers are accepted again while time remains.
  - 8d Practice retries may still replace the answer with a better attempt, but only for the question being retried and only while the interview is unfinished.
  - 8e A page loaded before this release sends no question reference. Its answer is saved only if the current question has none, never overwrites, and refusals use the existing error format.
  - 8f Each answered question gets at most one next question, even if submitted twice.

### Trust, privacy and leaving
- [ ] **9** An interview started before this release and finished on request does not count towards "Job ready".
  - 9a **Recognised without migration:** interviews started from this release on carry a marker written at the start. No marker means "started before". The exclusion is stored with the result when it is finished.
  - 9b "On request" means the Report tab recovery button only. "End interview", time running out and the last answer count as usual.
  - 9c An excluded interview is treated like a practice interview: left out of the verdict, the home card and the report card with its counts. Its report, the score trend and the learning plan still include it.
  - 9d Its report says "This interview was started before an update, so it doesn't count towards Job ready." The note also shows when the report is reopened from the list. The printable report carries it too.
  - 9e Interviews already completed before this release keep counting exactly as before.
- [ ] **10** Users see, finish and close only their own interviews. Any other, unknown or malformed id gives "Interview not found" with no change and no AI call. A signed-out request is refused.
- [ ] **11** Leaving an active interview asks for confirmation where the browser allows it.
  - 11a A link inside the app shows "Leave this interview? Your sent answers are saved, but text you haven't sent will be lost. The clock keeps running." with "Stay" and "Leave". Stay keeps everything, including typed text. Signing out asks the same question before the session ends.
  - 11b Refresh, tab close and leaving the site use the browser's own dialog, whose text we cannot set.
  - 11c Some browsers, mainly on phones, and the Back button may not ask. Saved answers are then still available through criterion 1; no message claims otherwise.
  - 11d There is no question before the interview starts, after it is finished, or when switching tabs within the interview page.

### Flag
- [ ] **F1** One flag, `interview.finishRecovery` ("Finish interrupted interviews"), on by default, needs `interview.enabled`, listed in /admin/flags and FEATURE_FLAGS.md. A change takes effect on the next page load without a redeploy, within the existing flag cache time.
- [ ] **F2** It controls only the Report tab buttons in criteria 1 and 3. When off, those rows show "In progress" as today. Criteria 4 to 11 and the live page's buttons keep working.
- [ ] **F3** Switching it off or on needs no data change, and reports already made stay available.

### Tests
- [ ] **T** Automated tests cover reload, two tabs, double finish, AI failure then retry, 3 used attempts, the daily limit, the monthly cap, unreadable spending, a removed CV copy, an interview without the marker, and the flag off.

## Success Measure
The share of started interviews that stay unfinished goes down. The database already holds this; the owner should note the figure before release.

## Assumptions
- Finishing a practice interview is in scope, because its answers are just as stuck. Only continuing it is out.
- Recovering an interview uses the finish time as its completion date, as today.
- The flag's optional `NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY` default follows the pattern of every flag; nobody has to set it.
- Leave confirmation is always on, as it is neither a recovery button nor worth a second flag.
- The 60 seconds in 7b cover the whole attempt, main service and backup together. The 2 minutes run from the start of the attempt, so a new try never overlaps a running one.

## Decisions / Open Questions
Each has a default that ships; the owner can change it later.
1. **After 3 attempts:** later tries use the daily limit instead of closing the interview for good. Alternative: a hard stop, which would lose the interview.
2. **Provider failures use an attempt**, because a failed request can still cost money.
3. **Older recovered interviews** do not count towards "Job ready".
4. Which new interviews count towards "Job ready" is unchanged.

