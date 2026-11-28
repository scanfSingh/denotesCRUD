# Design: interview-progress-tracking

## Approach
Extend the final-evaluation LLM response with an optional `answerScores` array (`{turn, topic, score}`), sanitize it in a pure helper, and persist one document per answer in a new `interviewAnswerScores` collection (userId-scoped) at the same moment the session is completed. Per-session scores are not duplicated: the trend reads `feedback.score` from `interviewSessions`. A pure aggregation module turns sessions + answer scores into trend points, per-topic stats and weak-topic suggestions; a pure matcher links suggestions to the user's topics. A new server-action file exposes a single `getMyInterviewProgress()` read, plus an on-demand `generateRevisionTip(topic)` that calls Gemini (Groq fallback) using the same pattern as `lib/interview/insightsGenerator.ts`.

The UI is a third tab, "Progress", in `app/mock-interview/page.tsx`, implemented as a separate client component `ProgressPanel` to avoid growing the 1000+ line page. Everything is gated by the new flag `interview.progressTracking` (on top of `interview.enabled`).

Weakness definition: a topic's average = mean of all its stored answer scores (all time, capped to the most recent 200 answers); weak when average < threshold (default 6) and at least one answer scored below the threshold. Suggestions are ranked by average ascending, then weak-answer count descending, max 8. Topic labels are normalized (trim, collapse whitespace, case-insensitive key; display the most recent casing). The prompt tells the model to prefer the session's selected skills as labels to keep the taxonomy stable.

Early-end sessions with the fallback score 0 carry no `answerScores` and are excluded from the trend (score must be 1-10). Pre-existing sessions have no answer scores: they show in the trend but not the topic breakdown.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/featureFlags.ts | modify | Add `interview.progressTracking` (`NEXT_PUBLIC_FF_INTERVIEW_PROGRESS !== "false"`). Automatically appears in admin dashboard via `listToggleableFlags`. |
| lib/interview/generator.ts | modify | Add `answerScores` to the feedback variant of `InterviewResult`; extend SYSTEM_PROMPT feedback JSON with `"answerScores": [{"turn": <1-based>, "topic": "<short skill>", "score": <1-10>}]`; parse (raw) in `parseResult`. Existing fields unchanged; absent array tolerated. |
| lib/interview/progress.ts | create | Pure helpers: `sanitizeAnswerScores`, `aggregateProgress`, `matchUserTopics`, `normalizeTopicKey`, `WEAK_THRESHOLD` access. No I/O. |
| lib/interview/answerScoreStore.ts | create | Mongo access for `interviewAnswerScores`: `saveAnswerScores`, `getAnswerScoresForUser(userId, limit)`, `getAnswerScoresForTopic(userId, topicKey, limit)`. All queries filter by `userId: new ObjectId(userId)`. |
| lib/interview/revisionTipGenerator.ts | create | `generateRevisionTip({topic, weakAnswers})` - Gemini primary, Groq fallback via `interviewConfig`; returns short plain-text tip. |
| lib/interview/config.ts | modify | Add `weakScoreThreshold: Number(process.env.INTERVIEW_WEAK_SCORE_THRESHOLD ?? "6")`. |
| lib/interview/store.ts | modify | No schema change; add `getCompletedSessionScores(userId, limit)` returning `{id, role, difficulty, score, completedAt}` for completed sessions with feedback. |
| app/interview-actions.ts | modify | In `submitInterviewAnswer` and `endInterviewEarly`, after `completeInterviewSession`, if the flag is on, sanitize and `saveAnswerScores` (wrapped in try/catch: a failure to save scores must not fail or block the interview result). |
| app/interview-progress-actions.ts | create | `"use server"`: `getMyInterviewProgress()` and `getMyRevisionTip(topic)`. Auth via `getCurrentUserId()` from `app/actions.ts`; flag check; uses `getTopics()` for topic linking. |
| app/mock-interview/ProgressPanel.tsx | create | Client component: trend list/sparkline (inline SVG, no new dependency), topic breakdown bars, "Revise next" list with links and "Get a tip" buttons, empty state. |
| app/mock-interview/page.tsx | modify | Add `"progress"` to `TabId`; render third tab only if `useFeatureFlags().interview.progressTracking`. |
| app/components/FeatureFlagsProvider.tsx | verify | Already provides the flag object; confirm the new key flows through (expected no change). |
| FEATURE_FLAGS.md | modify | Document `NEXT_PUBLIC_FF_INTERVIEW_PROGRESS`. |
| MOCK_INTERVIEW_SETUP.md | modify | Document progress tab, data stored, `INTERVIEW_WEAK_SCORE_THRESHOLD`. |

## Data Model
New collection `interviewAnswerScores` (one doc per answered question):
```ts
interface InterviewAnswerScoreDoc {
  _id?: ObjectId;
  userId: ObjectId;        // scope for every query
  sessionId: ObjectId;
  turnIndex: number;       // 0-based index into session.turns
  question: string;
  answer: string;          // copied so weak-answer tips don't need a session join
  topic: string;           // display label, e.g. "React hooks"
  topicKey: string;        // normalized lowercase key for grouping
  score: number;           // integer 1-10
  createdAt: Date;
}
```
Indexes (created lazily or documented): `{userId: 1, createdAt: -1}`, `{userId: 1, topicKey: 1}`, unique `{sessionId: 1, turnIndex: 1}` so a retried completion is idempotent (use upserts / ignore duplicate-key errors).

`interviewSessions` is unchanged (per-session score remains `feedback.score`). `interviewInsights` is unchanged.

Derived (not stored) shapes returned to the client:
```ts
interface ProgressView {
  trend: { sessionId: string; role: string; difficulty: string; score: number; completedAt: string }[]; // oldest -> newest
  topics: { topic: string; averageScore: number; answerCount: number; weakCount: number }[];          // weakest first
  suggestions: { topic: string; averageScore: number; weakCount: number; matchedTopic?: { id: string; title: string } }[];
  hasAnswerData: boolean;
}
```

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getMyInterviewProgress()` (app/interview-progress-actions.ts) | Yes (`getCurrentUserId`) | none | `ProgressView`; empty view if unauthenticated or flag off |
| `getMyRevisionTip(topic: string)` (app/interview-progress-actions.ts) | Yes | topic label (trimmed, max 80 chars, must match one of the user's stored topic keys) | `{success: true, tip: string}` or `{success: false, error: string}`; fails with "disabled" when flag off |
| `submitInterviewAnswer` / `endInterviewEarly` (app/interview-actions.ts) | Yes (existing) | existing | existing result; side effect: answer scores saved when flag on |

No new API routes.

## UI
- Server vs client: `ProgressPanel` is a client component (it fetches via the server action on mount/tab activation and handles "Get a tip" clicks); the page is already `"use client"`.
- Tab "Progress" added after "Report" using the existing `Tabs` component. Hidden when the flag is off.
- Sections: (1) Score trend: inline SVG line/sparkline plus a list of sessions (date, role, `n/10`); (2) By topic: horizontal bars with average and answer count, weakest first; (3) Revise next: weak topics, optional "Open topic" link to `/topics-view` (topic page, matched by title), "Get a tip" button with loading/error states. Use existing slate/purple styling and `tabular-nums`.
- Topic matching: `matchUserTopics` lowercases both sides and matches when the suggestion label equals a topic title, or one contains the other as a whole-word phrase; first best (exact before partial) match wins. Links point to `/topics-view` (no deep-link support was found in the existing pages; verify during implementation and use `/topics` otherwise).
- Accessibility: tab and buttons labelled; bars have text values, not colour alone.

## Feature Flag / Env
- Flag: `interview.progressTracking` in `lib/featureFlags.ts`, env `NEXT_PUBLIC_FF_INTERVIEW_PROGRESS` (default on; `"false"` disables). Requires `interview.enabled`. Document in FEATURE_FLAGS.md and MOCK_INTERVIEW_SETUP.md.
- Server-side gating: the server actions check `featureFlags.interview.progressTracking` (static env flag; admin DB overrides are client-provided via FeatureFlagsProvider, so server checks use the static flag, matching how existing actions behave - verify against `lib/featureFlagOverrides.ts` during implementation).
- New env var: `INTERVIEW_WEAK_SCORE_THRESHOLD` (optional, default `6`), read in `lib/interview/config.ts`, documented in MOCK_INTERVIEW_SETUP.md. No new LLM provider vars; reuses `GEMINI_API_KEY` / `GROQ_API_KEY`.
