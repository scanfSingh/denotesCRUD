# Test Plan: interview-rounds-practice-mode

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Round radio group, default Technical | fieldset/legend "Which round?", 4 radios with descriptions, Technical checked; selecting another changes selection | app/mock-interview/__tests__/RoundModePicker.test.tsx | none |
| 2 | Mode radio group, default Practice | "How do you want to practise?" radios, Practice checked, descriptions shown | app/mock-interview/__tests__/RoundModePicker.test.tsx | none |
| 3 | "Starting level" + adaptive checkbox | label text, checkbox checked by default with hint, duration/CV controls still present | app/mock-interview/__tests__/page.rounds.test.tsx | interview actions, feature flags provider |
| 4 | Start button label | `buildStartLabel` returns "Start technical practice · 30 min" etc.; button text updates with selection | lib/interview/__tests__/rounds.test.ts, page.rounds.test.tsx | fetch |
| 5 | Start request fields and enum validation | route accepts valid round/mode/adaptive, invalid values fall back to technical/real; stored on session | app/api/interview/__tests__/start.rounds.test.ts | auth, store, generator, guard |
| 6 | Per-round prompt contains rubric | `buildSystemPrompt` for each round includes its style and rubric keywords (STAR, trade-offs, confidence, correctness); final prompt includes rubric | lib/interview/__tests__/generator.rounds.test.ts | fetch (Gemini) |
| 7 | Practice feedback panel | after submit, region with aria-live polite, heading, "N / 10", three lists, both buttons, best-attempt note | app/mock-interview/__tests__/AnswerFeedbackPanel.test.tsx, page.practice.test.tsx | interview actions |
| 8 | One call per answer, one for retry | `submitInterviewAnswer` calls generator once (feedback+question parsed together); `retryInterviewAnswer` calls feedback-only once | app/__tests__/interview-actions.practice.test.ts | generator, store, auth, guard |
| 9 | enforceAiUse on every AI call | guard called before generator for submit, retry, end; limit/budget errors return friendly result and no generator call | app/__tests__/interview-actions.practice.test.ts | guard, generator |
| 10 | Retry keeps best score | lower retry does not reduce `bestScore`; higher retry raises it; stored answer matches best | app/__tests__/interview-actions.practice.test.ts | store |
| 11 | Malformed feedback fallback | parser returns `feedback: null` + question for bad JSON/missing fields/out-of-range score; UI shows "Feedback unavailable for this answer" and Next works | lib/interview/__tests__/generator.rounds.test.ts, page.practice.test.tsx | fetch |
| 12 | Top-bar chips and level chip | chips "<Round> · Practice mode", "Question N", level chip only when adaptive with harder/easier/same text | app/mock-interview/__tests__/page.practice.test.tsx | interview actions |
| 13 | Adaptive transitions | `nextLevel`: >=8 harder, <=5 easier, 6-7 same, clamped at easy/hard; level recorded on next turn | lib/interview/__tests__/rounds.test.ts, interview-actions.practice.test.ts | store |
| 14 | Real mode unchanged | no feedback panel, no retry; submit result has no feedback; flow identical to today | app/mock-interview/__tests__/page.test.tsx (existing), page.practice.test.tsx | interview actions |
| 15 | Practice excluded from verdict/report card | `computeJobReadyVerdict` and `buildSnapshot` ignore practice points (5 real + practice noise stays ready; 4 real + practice stays insufficient); report-card question count/skills real-only | lib/interview/__tests__/jobReadyVerdict.test.ts, lib/reportCard/__tests__/snapshot.test.ts, app/__tests__/report-card-actions.test.ts | store, answerScoreStore |
| 16 | Practice feeds topic stats/learning plan | `aggregateProgress` topic stats include practice answers; trend keeps practice points labelled | lib/interview/__tests__/progress.test.ts | none |
| 17 | History labels | list and detail show round and mode labels; defaults Technical/Real for old sessions | app/mock-interview/__tests__/page.rounds.test.tsx, lib/interview/__tests__/sessionView.test.ts | interview actions |
| 18 | Backwards-compat defaults | `normalizeSessionSettings` and store reads default missing fields to technical/real/non-adaptive; old sessions submit as before | lib/interview/__tests__/rounds.test.ts, store.test.ts | mongodb |
| 19 | Server action enum validation | actions/route reject or normalise bad round/mode; unknown value never reaches the prompt | app/__tests__/interview-actions.practice.test.ts, start.rounds.test.ts | auth |
| 20 | Flag off unchanged | with `interview.roundsPractice` false: no picker/checkbox, button "Start interview", request omits new fields, server forces technical/real | app/mock-interview/__tests__/page.rounds.test.tsx, start.rounds.test.ts | feature flags provider |
| 21 | Accessible, 44px, theme-safe styling | radios in fieldset with legend, reachable by role radio/radiogroup | RoundModePicker.test.tsx | none |

## Notes
- Criterion 21: the 44px target size and mono-theme appearance cannot be asserted in jsdom (no layout/CSS); tests cover only fieldset/legend/radio roles. The reviewer should record sizing/theme as explicit gaps and check class names (`min-h-11`) by reading code.
- Use `getByRole` queries first; mock `@/lib/mongodb`, `@/lib/auth`, `@/lib/aiLimits/guard`, and `fetch` (never real Gemini/Groq).
