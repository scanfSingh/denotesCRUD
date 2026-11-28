# Design: job-ready-interview-feedback

## Approach
Three pure modules carry the logic and are reused everywhere: `matchCvTopics` (answer label to CV topic), `readiness` (per-CV-topic aggregates, covered/weak counts, next 3) and `feedbackSection` (build, upsert-by-session, trim, strip the interview-feedback section). Data access stays thin.

1. **Questions from the CV.** `app/api/interview/start/route.ts`, when `interviewFeedback` is on, loads the user's CV topic titles (`listCvTopics`). Blank skills and no uploaded file: `skills = titles` (max 12). Titles are always stored on the session as `cvTopicTitles` and passed to the generator as `cvTopics`, which adds a "Preferred topic labels" line to both the question and final prompts. The response gains `cvTopicCount` and `resumeSource: "saved" | "upload"` for the UI.
2. **Per-answer feedback without new calls.** The final prompt's `answerScores[]` schema gains optional `feedback` and `tip` (each at most 160 characters, "include for at most the 12 lowest-scoring answers"). `sanitizeAnswerScores` keeps them as clamped plain strings (strip tags and control characters, trim, 200 char cap). `saveAnswerScores` stores them via `$setOnInsert` (idempotent, no rewrite on retry). Output growth is bounded (12 x ~350 chars), well inside the 60 s function.
3. **Mapping at read time.** Nothing stores `cvKey` on score rows. `matchCvTopics(topicKey, cvTopics)` returns the CV topic with `cvKey === topicKey`, else the first whose key is a whole phrase inside the label or vice versa (reuse `containsWholePhrase` rules; export a shared helper from `progress.ts`). Progress and the readiness summary group the recent answers (same 200 window, `getWeakThreshold`) by matched CV `cvKey`.
4. **Append feedback.** A new `appendInterviewFeedback(userId, sessionId)` runs from `persistAnswerScores`'s caller path after the scores are saved, in both completion paths, flag and opt-out gated and wrapped in try/catch (never affects the interview result). It reads that session's answer rows, groups by matched CV topic, builds one block per topic and upserts it into the topic description with an optimistic write (`updateOne({_id, userId, description: previous}, ...)`; on `matchedCount 0` re-read and retry once, then skip). One `scheduleUserContentReindex` per interview.
5. **Summary.** `getReadinessSummary()` server action returns a client-safe view from CV topics + recent answers. `useHomeData` adds a `readiness` source; `JobReadyCard`'s done state renders `ReadinessSummary` when the flag is on and data is ready, else the Phase 1 "CV topics ready" content.

## Feedback section format (must survive Tiptap)
Tiptap StarterKit drops `<section>`, `data-*`, and comments on the first save, so markers are visible heading text built from nodes StarterKit keeps. Appended at the end of the description:
```html
<hr>
<h2>Interview feedback</h2>
<h3>Mock interview, 28 Nov 2026 (ref 1a2b3c4d5e6f)</h3>
<p>Average score 5.5/10 across 2 answers.</p>
<ul><li><p>Feedback: ...</p></li><li><p>Tip: ...</p></li></ul>
<h3>Mock interview, 12 Dec 2026 (ref 9f8e7d6c5b4a)</h3>
...
```
- Section start = the first root `<h2>Interview feedback</h2>` (exact text after tag strip). If the user deleted the heading, a new section is created and the dedupe below still finds old blocks by ref.
- Block = an `<h3>` whose text matches `/\(ref ([0-9a-f]{12})\)$/` plus following nodes up to the next `<h3>`, `<h2>`, or `<hr>`. `ref` = last 12 hex chars of the sessionId (random and counter bytes of the ObjectId, so unique per user in practice). Upsert by ref: replace that block in place if present, otherwise append before the end of the section.
- The section ends at the end of the document. The leading `<hr>` is only a visual separator; it is added when the section is created. User text typed after the last block is treated as part of the last block's content by the parser and is preserved verbatim when the block is not replaced; replacing a block removes only nodes up to the next boundary, so the writer must only replace blocks it can match by ref and leave every other character untouched (unit-tested with a user paragraph after the section).
- Cap: more than `MAX_FEEDBACK_SESSIONS` (5) blocks drops the oldest (first in document order). Each block holds at most 3 answers (lowest scores first), each string clamped (feedback/tip 200 chars).
- All text through `escapeHtml` (exported from `lib/jobReady/cvPlanner.ts`); the builder emits only the fixed tags above, never model markup.
- `stripInterviewFeedback(html)`: removes from the `<hr>` immediately before the heading (if present) or from the heading to the end of document. Idempotent; returns input unchanged when no section.

## cvDescriptionHash semantics
`cvDescriptionHash` stays the sha256 of the originally generated HTML and is never rewritten by appends. Everywhere "edited" is decided, compare `sha256Hex(stripInterviewFeedback(description))` to the hash. Concretely `deleteUneditedCvTopics` (lib/jobReady/cvTopicStore.ts) changes its predicate, and a small exported `isCvTopicUnedited(description, hash)` is the single place for it. Decision recorded: feedback-only change = unedited (it is derived from interview history that stays in Progress). Consequence: "Delete CV + delete unedited topics" removes the topic and its appended feedback; the delete dialog copy in `app/profile/CvSection.tsx` adds "Interview feedback added to those topics is removed with them." If the user opens and re-saves a topic in the editor, Tiptap may normalise the HTML and it counts as edited, same as Phase 1.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/featureFlags.ts` | modify | Add `jobReady.interviewFeedback`, `jobReady.readinessSummary`. |
| `lib/jobReady/gates.ts` | create | `isInterviewFeedbackEnabled()`, `isReadinessSummaryEnabled()` (static flag + dependency checks, server and shared). |
| `lib/jobReady/cvMatch.ts` | create | Pure `matchCvTopics`, `groupAnswersByCvTopic`. |
| `lib/jobReady/readiness.ts` | create | Pure `buildReadiness(cvTopics, answers, threshold)`, types `ReadinessView`, `CvTopicStat`. |
| `lib/jobReady/feedbackSection.ts` | create | Pure `buildFeedbackBlock`, `upsertFeedbackBlock`, `trimFeedbackBlocks`, `stripInterviewFeedback`, `isCvTopicUnedited`, constants. |
| `lib/jobReady/feedbackStore.ts` | create | `appendInterviewFeedback(userId, sessionId)`: reads session scores, matches, writes topics with optimistic concurrency, one reindex. Reads the opt-out. |
| `lib/jobReady/cvPlanner.ts` | modify | Export `escapeHtml` use only (already exported); no behaviour change. |
| `lib/jobReady/cvTopicStore.ts` | modify | `deleteUneditedCvTopics` uses `isCvTopicUnedited`; add `listCvTopicsForMatching(userId)` returning `{id,title,cvKey}`. |
| `lib/jobReady/stateStore.ts` | modify | `getFeedbackAppendEnabled`, `setFeedbackAppendEnabled` (field `interviewFeedbackAppend?: boolean`, absent = on). |
| `lib/jobReady/types.ts` | modify | `JobReadyView.feedbackAppend: boolean`. `buildView` in `lib/jobReady/view.ts` fills it. |
| `lib/jobReady/view.ts` | modify | Add `feedbackAppend`. |
| `lib/interview/progress.ts` | modify | `SanitizedAnswerScore` gains optional `feedback`, `tip`; `ProgressView` gains optional `cvTopics?: CvTopicStat[]`, `otherTopics?: TopicStat[]`; export `containsWholePhrase`. Existing fields and behaviour unchanged. |
| `lib/interview/answerScoreStore.ts` | modify | Store `feedback`, `tip`; add `getAnswerScoresForSession(userId, sessionId)`. |
| `lib/interview/generator.ts` | modify | `InterviewSessionInput.cvTopics?: string[]`; prompts mention preferred labels and ask for `feedback`/`tip` (cap 12); `parseResult` unchanged shape. |
| `lib/interview/store.ts` | modify | `InterviewSessionDoc.cvTopicTitles?: string[]`; `createInterviewSession` accepts it. |
| `app/api/interview/start/route.ts` | modify | CV topic seeding, `resumeSource`, `cvTopicCount` in response; flag gated. |
| `app/interview-actions.ts` | modify | Pass `cvTopics: doc.cvTopicTitles` to the generator; call `appendInterviewFeedback` after `persistAnswerScores` (both paths). |
| `app/interview-progress-actions.ts` | modify | `getMyInterviewProgress` adds `cvTopics`/`otherTopics` when `interviewFeedback` on. |
| `app/job-ready-actions.ts` | modify | Add `getReadinessSummary()`, `setInterviewFeedbackAppend(enabled)`. |
| `app/mock-interview/page.tsx` | modify | Setup copy: which CV is used, CV topic count, uploaded-file override text; read `resumeSource`/`cvTopicCount` from start response (existing setup state handling kept). |
| `app/mock-interview/ProgressPanel.tsx` | modify | "Your CV skills" section and "Other topics"; existing sections remain. |
| `app/components/home/ReadinessSummary.tsx` | create | Client presentational component for the done state. |
| `app/components/home/JobReadyCard.tsx` | modify | Done state renders `ReadinessSummary` when props include readiness data and flag on. |
| `app/components/home/useHomeData.ts` | modify | New `readiness` source (flag gated, lazy import). |
| `app/components/home/SignedInHome.tsx` | modify | Pass readiness source to the card; pass `hideRevise` to the widget when the summary is shown. |
| `app/components/InterviewProgressWidget.tsx` | modify | New optional prop `hideRevise?: boolean` hides the "Revise next" block. |
| `app/profile/CvSection.tsx` | modify | Toggle "Add interview feedback to my CV topics"; delete dialog copy about feedback. |
| `FEATURE_FLAGS.md`, `MOCK_INTERVIEW_SETUP.md` | modify | Flags, dependencies, data stored, append behaviour, opt-out. |

All paths above were verified to exist except those marked create.

## Data Model
- `interviewSessions`: optional `cvTopicTitles: string[]` (titles only, max 12).
- `interviewAnswerScores`: optional `feedback: string`, `tip: string` (plain text, each at most 200 chars). No `cvKey` stored (mapping is computed at read time). Old rows unaffected.
- `jobReadyState`: optional `interviewFeedbackAppend: boolean` (absent or true = on).
- `topics`: no schema change; `description` gains the feedback section; `cvDescriptionHash` untouched.
- Recommended index: `interviewAnswerScores` `{ userId: 1, sessionId: 1 }` (not auto-created).

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `POST /api/interview/start` (modified) | yes (401) | existing form fields | existing fields plus `resumeSource`, `cvTopicCount` |
| `submitInterviewAnswer`, `endInterviewEarly` (modified) | yes | unchanged | unchanged; side effect: feedback append (failure-tolerant) |
| `getMyInterviewProgress()` (modified) | yes | none | `ProgressView` plus optional `cvTopics`, `otherTopics` |
| `getReadinessSummary()` | yes | none | `ReadinessView` (below); disabled view when flag/deps off or signed out |
| `setInterviewFeedbackAppend(enabled)` | yes | boolean | `{ success, error? }` |
| `getJobReadyState()` (modified) | yes | none | adds `feedbackAppend: boolean` |

```ts
interface CvTopicStat { cvKey: string; topicId: string; title: string; averageScore: number | null; answerCount: number; weakCount: number; weak: boolean }
interface ReadinessView {
  enabled: boolean; totalCvTopics: number; coveredCount: number; weakCount: number;
  averageScore: number | null;            // mean of per-topic averages over covered topics
  topics: CvTopicStat[];                  // every CV topic, CV order
  nextToRevise: { topicId: string; title: string; averageScore: number | null; reason: "weak" | "not-practised" }[]; // max 3
  hasInterviewData: boolean;
}
```
Next-to-revise ranking: weak topics ascending by average (tie: more weak answers, then title), then not-practised topics in CV order, cut to 3. Summary computed over the same 200 most recent answers as Progress. Never returns CV text or answers.

## UI
- **/mock-interview setup (client, existing page).** Under the resume field: "Using your saved CV: <file>. N CV topics will be covered." or, when a file is chosen, "Using uploaded file: <name> for this interview. Your CV topics still track your scores." Skills hint: "Leave blank to cover your CV topics." Text `text-slate-300`, live status not needed (static). The start button behaviour is unchanged.
- **ProgressPanel (client).** "Your CV skills" list: title, average (`tabular-nums`), answer count, text status "Needs work" / "On track" / "Not practised yet" (never colour only), bar with `role="meter"` or visible number. "Other topics" below reuses the existing topic list. Dark card styling matching existing panel classes.
- **ReadinessSummary (client, inside the existing JobReadyCard section).** Heading "How job-ready am I?" (`h2`, `aria-labelledby`), three stat tiles (Covered "2 of 8", Average "6.4 / 10" or "No interviews yet", Below target "3"), "Revise next" list of up to 3 links (title, score or "Not practised yet"), CTA button "Practise in a mock interview" (link, min-h-11, hidden if `interview.enabled` off), plus the existing "Open topics" link and Replace CV. Solid indigo/slate colours; text `text-slate-200/300`, never `text-slate-500`. Skeleton while loading, inline error with Retry on failure (does not hide the rest of the card or home). Empty (no answers): "Complete a mock interview to see your readiness" instead of numbers.
- **InterviewProgressWidget.** `hideRevise` hides only the "Revise next" chips.
- **CvSection.** A labelled checkbox/switch (`aria-describedby` explaining "Adds dated feedback and tips from your mock interviews to your CV topic pages. Your own text is never changed.").
- Server vs client: all UI above is existing client components; pure logic in `lib/`.

## Feature Flag / Env
- `jobReady.interviewFeedback` (`NEXT_PUBLIC_FF_JOB_READY_INTERVIEW`, default on, `!== "false"`): CV-seeded interviews, per-CV scoring on Progress, feedback append. Effective only when `interview.enabled`, `interview.progressTracking`, `jobReady.cvOnboarding`, `topics.enabled` are on.
- `jobReady.readinessSummary` (`NEXT_PUBLIC_FF_JOB_READY_SUMMARY`, default on): home summary. Same four dependencies. Independent of `interviewFeedback` (works from any scored answers; without it, answers rarely map to CV titles, which the doc notes).
- Flags auto-appear in the admin dashboard via the flags list. Server checks use the static env flag like other interview actions; `lib/jobReady/gates.ts` centralises dependency logic.
- No new env vars, no new provider config; LLM stays on the existing final evaluation call.
- Privacy: never log CV text, answers, questions, feedback, tips, topic titles from the CV or HTML; log userId, sessionId, counts, durations only. Every query includes `userId`; session read goes through `getInterviewSession(sessionId, userId)`.
