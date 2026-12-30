# Proposal: feedback-per-answer

## Problem Statement
A job seeker who finishes a mock interview sees one overall score, although a score for each answer, and a tip for the weakest ones, may already be stored. They cannot tell which answers to work on. An interview can also start without a role, so its questions may be for a job the user never chose, and a very short interview counts towards "Job ready" as much as a full one.

## Goals
- Users see, beside each of their answers, the stored score and tip, and are told plainly when there is none.
- Every new interview is for a role the user gave, and starting again stays quick.
- New real interviews need at least 5 answers to count towards "Job ready", and users know this before they start.

## Non-Goals
- New AI calls, or scoring old or unscored answers.
- Changing overall scores, stored data, daily practice, or the average and number of interviews "Job ready" needs.
- Per-answer scores while a real interview is open, or on anything public.
- Showing the stored per-answer feedback text, or a warning about the minimum in the "End this interview?" question.
- A migration, new flag, required environment variable, dependency or paid service.

## User Stories
- **Must** A. As a user, I see the score and tip for each answer in my report, so I know what to improve. (1)
- **Must** B. As a user, I am asked for a role before an interview starts, so the questions fit the job I want. (2a-2e)
- **Should** C. As a returning user, I find my earlier role already filled in, so I can start again without typing. (2f-2i)
- **Must** D. As a user, I know how many answers make an interview count, before I start and when it did not count. (3)
- **Must** E. As a visitor, what I read about scores matches what I get. (4)

## Acceptance Criteria
"Answer" means a saved answer that is not blank. "N" is the number of answers. The "scores flag" is `interview.progressTracking`; the "verdict" is on when that flag and `interview.jobReadyVerdict` are both on.

### Where per-answer scores appear
| Place | Per-answer score and tip |
|---|---|
| Report shown right after finishing; past interview opened in the Report tab; its print/PDF page | Yes |
| "Download my data" | Unchanged: it already contains every stored score and tip in `data/answer-scores.json` |
| Public report card and its preview image | Never: no per-answer score, tip, question or answer |
| Past interviews list, home page, Progress and Learning Plan tabs, CV topic pages | Unchanged |
| A real interview that is still open, also after Continue | Never |
| A practice interview that is still open | Unchanged (feedback after each answer) |

### Per-answer scores
- [x] **1** In each "Yes" place, every answer is followed by "Score: 7/10" (its stored score), or by the "Best" line of 1f, and, if a tip is stored, "Tip: <text>". The overall score, summary and lists are unchanged.
  - 1a The report shown right after finishing lists the questions and answers with the same scores as the same interview opened later.
  - 1b An answer without a stored score says "Not scored". This applies to each such answer when only some are scored, and to all answers of an older interview, which still opens.
  - 1c A score appears only beside the answer it was stored for. If the stored question and answer do not match the ones shown, the answer says "Not scored". Unanswered questions before it do not shift scores.
  - 1d An unanswered question shows no score, tip or "Not scored".
  - 1e If the scores cannot be read, the report still opens and says once "We couldn't load the scores for your answers. Please open this report again later." No answer then says "Not scored".
  - 1f Practice: the existing "Best: 7 / 10" line in the transcript keeps its format and conditions (practice interview, rounds flag on, best score stored). Where it shows, neither "Score" nor "Not scored" does; the tip still shows. Where it does not show, 1 and 1b apply.
  - 1g With the scores flag off, every place looks as it did before this change and says nothing about missing scores. Turning it on again shows the scores that were stored.
  - 1h Opening or reloading a report makes no AI call and changes no stored data.
  - 1i Only the interview's owner can get its scores and tips.

### Role
- [x] **2** An interview cannot start without a role. An empty, missing or whitespace-only role is refused, on the page and on the server.
  - 2a Page: "Enter a target role to start your interview." appears under "Target role" as an alert, the field takes focus, and no request is sent. The message goes away when the user types.
  - 2b If the CV is missing too, both messages show and focus goes to the first field with a problem. Everything entered, including a chosen file, is kept.
  - 2c Server: the reply has status 400 and the same message. No interview is created, no CV is saved, no daily limit is used and no AI call is made.
  - 2d The page shows the server's refusal under "Target role" too.
  - 2e A given role is stored without spaces around it. No default role is used for a new interview. Existing interviews keep their stored role and can be opened, continued and finished.
- [x] **2f** With no role in the link, the empty field is filled with the role of the most recent of the 20 interviews the page already loads, and "From an earlier interview. You can change it." shows below it until the user edits it. With a saved CV, the user can then start without typing.
  - 2g A role in the link (`?role=`) wins. A suggestion never replaces anything the user typed, also when it arrives late or the user cleared the field.
  - 2h Interviews without a stored minimum (3d) whose role is "Software Engineer" are skipped, because that may have been the old default. The next most recent one is used.
  - 2i With no usable interview, or if the list cannot be loaded, the field stays empty with no error, and the user can type a role.

### Minimum number of answers
- [x] **3** A real interview started after this release counts towards "Job ready" only with 5 or more answers. With 4 it does not count; with 5 it does. The number is set in one place, and all texts use it.
  - 3a An interview that does not count is left out of the verdict, its graph and the report card with its counts. It still gets its full report, and still appears in the Progress tab.
  - 3b Ending early, running out of time and finishing from the Report tab all follow the same rule. Ending with 1 to 4 answers still gives feedback; with none it closes as today.
  - 3c Interviews started before this release, finished or still in progress, follow the old rule whatever their number of answers, also when continued afterwards. Nobody's current "Job ready" status or report card changes because of this release.
  - 3d The minimum is stored with each interview when it starts, whatever the flags, and applies to that interview. Changing the number or a flag later does not change it.
  - 3e Interviews left out by the earlier recovery rule stay out, with their existing note. Practice interviews never count, whatever their number of answers.
  - 3f With too few interviews for a verdict, the app says "Complete 5 interviews that count to get your verdict (2 of 5 done).", and the label for screen readers uses the same words. Interviews that do not count do not add to the 2.
- [x] **3g** Before the start, above the start button: "An interview needs at least 5 answers to count towards Job ready."
  - 3h With practice selected it reads instead "Practice interviews don't count towards Job ready." It changes at once when the mode changes.
  - 3i With the verdict off, neither text shows.
  - 3l The "Real interview" choice says "Can count towards Job ready." instead of "Counts towards Job ready."
- [x] **3j** When the minimum was not met, the report says under the overall score: "This interview doesn't count towards Job ready. It has 3 answers and needs at least 5." ("1 answer" for one.)
  - 3k It shows right after finishing, for the past interview and on the print/PDF page, with the minimum stored for that interview. It does not show for practice, for interviews that count, or with the verdict off.

### Public wording
- [x] **4** Public texts about scores and "Job ready" match criteria 1 and 3, and their flag conditions stay as today.
  - 4a Home page: "Every answer gets a score out of 10." becomes "Your report shows scores out of 10 for your answers." and "and see a score for every answer" becomes "and see scores for your answers".
  - 4b Mock interview page: "Score every answer" becomes "Scores for your answers", with "See them in your report and track them over time and by topic."
  - 4c The home page answer to "How is "job ready" decided?" adds: "Practice interviews don't count, and new interviews need at least 5 answers." The mock interview page answer about length adds, with the verdict on: "An interview needs at least 5 answers to count towards Job ready."
  - 4d Report card, "How this is scored": "the last 5 completed interviews" becomes "the last 5 completed interviews that count", followed by "Practice interviews don't count, and newer interviews need at least 5 answers." This is true for cards shared earlier too.
  - 4e Other public wording stays. MOCK_INTERVIEW_SETUP.md and FEATURE_FLAGS.md describe the new behaviour.

## Decisions
- The existing scores flag controls the display, because scores are stored only while it is on.
- A short interview still gets a report and appears in Progress; only "Job ready" leaves it out.
- Delivery review, accepted in full: scores in the "download my data" interview files were cut, because that download already contains them.

## Assumptions
- A report opened in the moment before its scores are stored may say "Not scored"; opening it again shows them.
- A page loaded before this release may, until it is reloaded, send the old default role and show the older note for a short interview. An interview it starts follows the new minimum.
- The configured maximum number of questions stays at 5 or more (the default is 40).
