# Proposal: interview-continue

## Problem Statement
A job seeker whose interview is interrupted can now get feedback on the answers they gave (`interview-finish-recovery`, "release 1"), but cannot go on, even with most of the time left. A reload or a dead battery still costs them the rest of the interview.

## Goals
- While time remains, an interrupted interview can be continued where it stopped, on any device.
- The time left is honest: the clock never paused, and the server decides how much is left.
- Release 1 stays true. Criteria named "R1-n" are in `specs/changes/interview-finish-recovery/proposal.md`; R1-4 to R1-8 must keep holding.

## Non-Goals
- Continuing practice interviews, pausing or extending the clock, restoring half-typed answers.
- Scoring old interviews automatically, or showing more than the 20 most recent.
- Shorter interviews, per-answer scores in real mode.
- A migration, paid service, dependency, environment variable or second flag.

## User Stories
- **Must** F. As a user whose interview was interrupted, I continue it with everything I said still there. (12)
- **Must** G. As a user, I can see how much time I really have, and what I can do when it is gone. (13)
- **Must** H. As a user whose next question never arrived, I get it when I continue, and simultaneous requests never fetch it twice. (14)
- **Must** I. As a user with two tabs or devices, I lose no answer and always learn what happened. (15, 16)

## Acceptance Criteria
"Unfinished", N and "final scoring" mean the same as in release 1. "Time left" is the chosen duration minus the time since the original start, by the server's clock.

### Continuing
- [ ] **12** In "Past interviews", an unfinished real interview with time left shows "Continue (M min left)" beside the release 1 button: "Get feedback on your N answers", or "Close interview" when N is 0.
  - 12a It shows after a reload, on another device, and for interviews started before this release.
  - 12b M is whole minutes, rounded down. Under one minute it reads "Continue (less than 1 min left)". The label counts down while the list is open; at zero the button goes away without a reload and the release 1 button stays. If Continue had focus, focus moves to the release 1 button; an open confirmation stays open.
  - 12c Continue opens the Interview tab with every question and saved answer in the original order, at the current unanswered question, with an empty answer box. Role, difficulty and round are unchanged.
  - 12d From there it behaves like an interview that was never interrupted: answering, "End interview", time running out, the leave question (R1-11) and what counts towards "Job ready".
  - 12e Continue itself never makes an AI call and uses no daily limit. It works when the daily limit or monthly cap is reached.
  - 12f Continue is not shown for practice interviews (also when rounds and practice mode is switched off), for finished interviews, or when the maximum number of questions is reached and the last one is answered. Their release 1 buttons are unchanged.
  - 12g While an interview is open or being started in this page, no other row shows Continue. It returns once that interview is finished or left.
  - 12h While Continue is loading, it reads "Opening..." and no button in the list starts a second request. If it fails: "We couldn't open this interview just now. Please try again." Nothing is changed. While Continue is loading, "Start interview" starts nothing, and while an interview is starting, Continue starts nothing. A Continue reply never replaces an interview or report opened meanwhile.

### The clock
- [ ] **13** The original clock keeps running while the user is away. A continued interview says "The clock kept running while you were away." next to its countdown.
  - 13a A device clock that is wrong by hours, either way, changes neither the buttons, nor M, nor the countdown of a continued interview, nor whether R1-2a and R1-3 ask for confirmation. This also holds after the device was asleep. The countdown is within 5 seconds of the server's time left on a normal connection.
  - 13b Once time is up, only the release 1 button is offered.
  - 13c If time runs out between pressing Continue and the reply, the interview does not open and is not scored by itself. The row says "Time is up for this interview. You can get feedback on your N answers.", or with N of 0 "Time is up for this interview. There are no saved answers, so you can close it."
  - 13d If time runs out once the interview is open, also while a question is being fetched, it ends as in release 1 (R1-3, R1-6e, R1-7d).

### A missing next question
- [ ] **14** If the last answer was saved but no next question arrived, Continue opens the interview at once with all saved answers. The page then requests the question as "Try again" (R1-5c) does and shows that it is loading. An answered question is never shown as the current one.
  - 14a Each fetch that is started counts once in the daily limit, also when an earlier fetch for the same question failed. The monthly cap applies.
  - 14b For each answered question, one fetch runs at a time and one next question is stored, across Continue, "Try again" (R1-5c) and sending the answer, and across double clicks, tabs and devices. Requests that arrive meanwhile make no AI call and use no daily limit. A fetch that fails or is refused frees the question at once.
  - 14c Such a request keeps all answers on screen and shows "Your next question is already being prepared. Try again in a moment.", with "Try again" and "Get feedback on your N answers". Once the question is stored, "Try again" shows it with no AI call. If the interview has moved further meanwhile, "Try again" shows all saved questions and answers and the current unanswered question, as Continue does.
  - 14d A fetch that never ends does not block the interview: it is stopped after 60 seconds, and a new one is possible after 2 minutes. The 2 minutes apply only when a fetch ended without reporting back.
  - 14e When the fetch is refused or fails, the page keeps all answers and shows the message and buttons of R1-5a (daily limit), R1-5b (monthly cap) or R1-5c (other failure).
  - 14f It works when the saved CV copy has been removed.
  - 14g A page loaded before this release that gets the 14c reply shows its message with "Try again" and "Get feedback on your N answers".

### Two tabs or devices
- [ ] **15** The same interview may be open in two places. R1-7 and R1-8 decide which answer is saved, and no saved answer is lost or overwritten.
  - 15a Continue always shows what is saved at that moment, not what the list showed when it loaded.
  - 15b If final scoring is running, the interview does not open: "Your feedback is already being prepared. Check the Report tab in a minute." If scoring fails, Continue works again while time remains.
  - 15c If it was finished elsewhere: "This interview is already finished. You can open it in the Report tab." and the row shows the score. If it was closed without answers, the row reads "Ended - no answers". No AI call is made.
  - 15d The server applies 12f itself, using the stored mode. At the maximum with the last question answered: "There are no more questions in this interview. You can get feedback on your N answers." Practice: "Practice interviews can't be continued. You can still finish this one here." Nothing changes and no AI call is made.
- [ ] **16** Users can continue only their own interviews. Any other, unknown or malformed id gives "Interview not found" with no change, no AI call and no interview content. A signed-out request is refused. The reply never contains CV text, hidden levels or scores.

### Flag
- [ ] **17** The existing flag `interview.finishRecovery` also controls the Continue button; its description in /admin/flags and FEATURE_FLAGS.md says so.
  - 17a When off, rows look as in R1-F2. An interview already open keeps working, a page loaded before the switch may still use its Continue button until reloaded, and 14b and R1-4 to R1-8 stay in force.
  - 17b Switching it off or on needs no data change.

### Tests
- [ ] **T** Automated tests cover: reload, an interview from before this release, zero answers, a practice interview, the maximum number of questions, a wrong device clock both ways, a device that was asleep, time running out before the reply and while open, a missing question (success, daily limit, monthly cap, failure then retry, two requests at once, a fetch that never ends, "Try again" after the interview moved further, a removed CV copy), scoring in progress, finished elsewhere, another user's interview, and the flag off. The release 1 tests still pass.

## Success Measure
The share of started real interviews that stay unfinished goes down. Use of Continue itself is not measured.

## Assumptions
- M is rounded down so that it never promises more time than there is.
- Continue asks for no confirmation, because it changes nothing the user could lose.
- The 60 seconds and 2 minutes in 14d reuse the values of R1-7b.
- A question that arrives after time is up may already have used one daily request; it is not given back.
- While old and new server versions overlap during a deploy, 14b is not guaranteed.
- The countdown of an interview that was never interrupted is unchanged.

## Decisions / Open Questions
The delivery product owner's review was accepted in full; no disagreement remains. Main change: Continue only opens the interview, and the page then requests a missing question (14). None open.
