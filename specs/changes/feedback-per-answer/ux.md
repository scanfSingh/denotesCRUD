# UX: feedback-per-answer

Extends the current dark interview pages and the white print page. No new colours or tokens. Texts come from `proposal.md`; where the two differ, the proposal wins.

## 1. Answer list (shared component)
One component renders the questions and answers in the just-finished report and the past report. The print page keeps its own plain markup with the same texts and rules.

**Order**
- Just finished: heading and overall score, "doesn't count" note, summary, Strengths, Room to improve, Download PDF, learning plan, "Start another interview", then **Transcript (new, last)**.
- Past report and print page: as today, with the transcript last.

The transcript can hold 40 questions, so it comes after the buttons: the next steps stay in the same place, and the list ends the page as it does in a past report. No inner scroll, no collapsing, no "show more".

Phone and desktop have the same layout: question left, answer right, score and tip under the answer on the right, each box at most 85% wide.

### Classes
| Part | Classes |
|---|---|
| Section, just finished only | `mt-6 border-t border-white/[0.08] pt-6` |
| Heading, just finished | `<h3>` "Transcript": `mb-3 text-xs font-medium uppercase tracking-wider text-slate-400` |
| Heading, past report | Look unchanged; make the `<p>` an `<h3>` |
| List | `<ol role="list" className="space-y-4">`, one `<li className="space-y-2">` per question |
| Question and answer bubbles | As in `InterviewDetailView` today, plus `break-words` |
| "Score: 7/10" | `text-right text-xs font-medium text-slate-200 tabular-nums` |
| "Best: 7 / 10" | Unchanged: `text-right text-xs text-slate-400` |
| "Not scored" | `text-right text-xs text-slate-400` |
| Tip | `flex justify-end` around `max-w-[85%] rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-sm text-slate-200 whitespace-pre-wrap break-words`, starting with `<span className="font-medium text-amber-400">Tip: </span>` |
| Scores unavailable | Between heading and list: `mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200` |

Long tips wrap in full and are never cut; their text is left-aligned inside the box. Do not colour scores by value: the number carries the meaning.

**Print page:** inside the same `<li>`, after "A: ...": `<p className="font-medium break-before-avoid">Score: 7/10</p>`, `<p className="break-before-avoid">Tip: ...</p>`, or `<p className="break-before-avoid text-gray-700">Not scored</p>`. The unavailable message is a plain `<p className="mb-3">` above the list. The page has no "Best" line today, so practice shows "Score: 7/10".

### States
| State | Under the answer |
|---|---|
| Scored | "Score: 7/10" |
| Scored with tip | "Score: 4/10", then the tip |
| No stored score, some or all answers | "Not scored" under each; no extra summary message |
| Unanswered question | Question only, nothing below it |
| Scores could not be read | One message above the list: "We couldn't load the scores for your answers. Please open this report again later." No "Score", "Not scored" or tips. "Best" lines stay, because they come from the interview itself |
| Practice with a "Best" line | "Best: 7 / 10", then the tip if there is one. Never "Score" or "Not scored" as well |
| Practice without a "Best" line | "Score" or "Not scored" |
| Scores flag off | Just finished: no transcript section. Past report and print page: as today, "Best" lines included |

The scores arrive with the report, so there is no separate loading state.

### Accessibility
- Score and tip sit in the same `<li>` as their answer, straight after it in the DOM, so they are read together.
- On screen, question and answer differ only by side and colour. Add `<span className="sr-only">Question 1: </span>` and `<span className="sr-only">Your answer: </span>` inside the bubbles. The number counts every question, answered or not.
- Focus still goes to the report heading when it opens. The list takes no focus and is not a live region.
- The unavailable message is plain text without `role="alert"`: it is there when the report opens and is read in order.

## 2. "Target role" field
Same place, label and placeholder ("e.g. Backend Engineer"). Hint and error use the slot under the input, never both.

| State | Field | Under it |
|---|---|---|
| Empty, no suggestion | Placeholder | Nothing |
| From `?role=` | The link's role | Nothing |
| Suggested | Earlier role | "From an earlier interview. You can change it." |
| Edited, also when cleared | What the user typed | Nothing. No new suggestion until the page is loaded again |
| Late suggestion, field untouched and empty | Filled in; if the field has focus, select the text so typing replaces it | Hint; replaces a missing-role error |
| Late suggestion, field was edited | Unchanged | Unchanged |
| Start without a role | Red border, focus | "Enter a target role to start your interview." |
| CV missing too | Both errors | Focus goes to the file input, which comes first |
| Server refuses the role | Same as the missing-role error | The same text here, not above the button |
| List failed or no usable interview | As empty | Nothing; no error |

- Nothing is checked while typing or on blur, only on Start. Typing removes the role error only; the CV error stays until a file is chosen.
- Check both fields before stopping, so both messages show at once. Skills, round, level, duration and the chosen file stay as they are.
- The server's refusal needs its own code so the page does not compare texts. Every other start error stays above the button.
- After "Start another interview" the field keeps its value, as today.

**Classes.** Input: today's, with `border-white/[0.1] focus:border-purple-500` replaced by `border-red-400 focus:border-red-400` on error (as in the answer box). Hint: `mt-1.5 text-xs text-slate-400`. Error: `mt-1.5 text-xs text-red-400`, as for the CV.

**Attributes**
- Input: `aria-required="true"`; `aria-invalid={roleError ? true : undefined}`; `aria-describedby` is `role-error`, `role-hint` or absent. Do not use the native `required`: the browser's own bubble would replace our message.
- Error: `<p id="role-error" role="alert">`. Hint: `<p id="role-hint">`, not live.
- File input: the same `aria-invalid`, and `aria-describedby="resume-error"` with that id on its existing alert, because focus now goes there.

## 3. Rule before the start
One line after "Duration", above any start error and the button: `<p id="verdict-rule" role="status" className="text-xs text-slate-300">`. The button gets `aria-describedby="verdict-rule"`.

- Real: "An interview needs at least 5 answers to count towards Job ready."
- Practice: "Practice interviews don't count towards Job ready."
- Verdict off: no line and no `aria-describedby`.
- "Practice" means `roundsOn && mode === "practice"`. The setup mode is preset to practice even when the rounds flag is off, and the interview is then a real one.
- Keep the same element when the mode changes, so the new text is announced. It is information, so no warning colour or icon.

## 4. Report note
Reuse `NotCountedNote` (`mb-4 text-xs text-slate-300`) and the print page's `<p className="mt-4">`, in their current places under the overall score.

- Too few answers: "This interview doesn't count towards Job ready. It has 3 answers and needs at least 5." ("1 answer" for one).
- Left out by the earlier recovery rule: the existing text, unchanged.
- Counts, practice, or verdict off: no too-few-answers note.

Never show both notes. The number needed is the one stored with that interview.

Where there is no verdict yet, the text is "Complete 5 interviews that count to get your verdict (2 of 5 done)." The screen reader label uses the same words.

## 5. Contrast
Calculated on the page's `slate-950` with the strongest purple tint of the card; AA needs 4.5:1. Score 15.5, tip text 14.3, "Tip:" 10.2, "Not scored", "Best" and hint 7.2, unavailable message 13.4, rule and note 12.8, error text and border 6.6, print `gray-700` on white 10.3. Do not use `slate-500` for new text: it reaches only 4.0.

## 6. Check in the browser
At 375 and 1280 px, by keyboard and with a screen reader: every state above, 40 questions, a tip of several hundred characters, one very long word, and the print preview.
