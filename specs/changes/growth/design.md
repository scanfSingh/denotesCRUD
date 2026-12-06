# Design: growth

## Approach
Three independent slices behind two new flags. (1) Job match: a Server Component page `/job-match` hosting a client form; a server action validates and bounds the JD, enforces the AI guard, makes one JSON LLM call via the existing `generateJsonText`, parses it defensively, computes matched/gaps deterministically in pure code (the LLM only extracts role, level, skills, and a prep plan), and saves only the summary. (2) Analytics: a tiny `lib/analytics/events.ts` with `trackEvent(userId, name)` (flag-gated, deduped by a unique `{userId, name}` index plus `$setOnInsert` upsert, fully try/caught, never awaited by callers) and a pure/IO `funnel.ts` that aggregates for the admin overview. (3) Docs: `PRODUCTION_CHECKLIST.md`, `FEATURE_FLAGS.md`, `LAUNCH_PLAN.md`.

Decisions (automatic mode):
- **AI feature key:** reuse `"cv"` (CV analysis, 20/day). Adding a new key would need new types, env var, label and admin wiring for little benefit; spend caps are per provider anyway. `enforceAiUse(userId, "cv")` gives limit then budget with refund, exactly like CV upload.
- **JD bounds:** trimmed length 200..8000 characters, checked client-side and in the server action.
- **Storage:** collection `jobMatches`, `_id` = userId string, one doc, replaced per run: `{ role, level, requiredSkills, matched, gaps, plan, createdAt }`, with lengths capped. Raw JD is never stored or logged (not even a hash). No CV text. The page shows the saved latest result on load so the "Add gaps"/"Start interview" actions survive a refresh. Deleting is not offered in this change (summary contains no raw text); recorded as follow-up.
- **Weak skills:** a JD skill counts as a gap if it matches no CV topic or user topic title, or it matches a CV topic whose average interview score is below `getWeakThreshold()` (marked `weak: true`, reason shown). Matching uses `normalizeTopicKey` and `containsWholePhrase` from `lib/interview/progress`.
- **Add gaps as topics:** safe reuse of `createTopic` (auth-scoped, sanitised). New wrapper action loops over at most 10 gap titles, skips titles already present (case-insensitive), puts them in no subject. No new write path.
- **Interview from JD:** link only. `/mock-interview?role=<role>&skills=<csv>`. The setup form prefill is the only change to `page.tsx`: one effect plus parser from a new pure helper, applied while `phase === "setup"`. The user still uploads/uses the saved CV and clicks Start through the existing `/api/interview/start`. The link is shown only when `interview.enabled`.
- **Analytics scope without touching interview code:** `interview_started` and `interview_completed` first-times are derived at read time from `interviewSessions` (`$group` by `userId`, `min(createdAt)`, `min(completedAt)` where `status:"completed"` and not `endedWithoutAnswers`). No writes in `/api/interview/start`, `app/interview-actions.ts` or `lib/interview/store.ts`. `signup`, `cv_uploaded`, `report_card_shared`, `daily_practice_answered` are real events at existing server points. The same `analyticsEvents` doc is used so adding interview events later is trivial.
- **Dedupe:** every event is "first" semantics: unique index `{userId:1, name:1}`; insert via `updateOne({userId,name},{$setOnInsert:{createdAt}},{upsert:true})`; duplicate-key races are swallowed.
- **No PII:** document shape is exactly `{ userId: string, name: EventName, createdAt: Date }`. Unknown names are dropped at runtime.
- **Funnel semantics:** for a window of N days (7, 30), each step counts distinct users whose first event for that step falls inside the window. Sign-ups = `users.createdAt` in the window (covers users created before the feature shipped; the `signup` event is still recorded, deduped, for parity). Conversion = step / sign-ups and step / previous step, as a rounded percent capped at 100, `null` when the denominator is 0. Because steps are counted by event date rather than by sign-up cohort, existing users can push a step above sign-ups, hence the cap; the admin helper text states this.
- **Fire-and-forget:** callers do `void trackEvent(...)`; inside, everything is wrapped in try/catch and failures are swallowed silently (admin files may not log; elsewhere `logWarn` with scope only, no user data).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/featureFlags.ts` | modify | add `jobMatch.enabled`, `analytics.enabled`, `navigation.jobMatch` (all default on) |
| `lib/admin/flagMeta.ts` | modify | group labels and meta for new flags |
| `lib/db/indexes.ts` | modify | unique `analyticsEvents {userId,name}`, `analyticsEvents {name,createdAt}`; `jobMatches` needs none (`_id`) |
| `lib/jobMatch/types.ts` | create | `JobMatchSummary`, `ExtractedJd`, `JobMatchResult` |
| `lib/jobMatch/validate.ts` | create | `validateJd` (200..8000, trim, strips control chars) |
| `lib/jobMatch/extract.ts` | create | prompt builder, `parseExtraction(raw)` defensive JSON parse + sanitise |
| `lib/jobMatch/compute.ts` | create | `computeMatch(extracted, cvTopics, topics, stats)` pure matched/gaps/weak |
| `lib/jobMatch/store.ts` | create | `getJobMatch`, `saveJobMatch` (summary only) |
| `lib/jobMatch/gates.ts` | create | `isJobMatchEnabled()` |
| `app/job-match-actions.ts` | create | `analyzeJobDescription`, `getLatestJobMatch`, `addJobMatchGapsAsTopics` |
| `app/job-match/page.tsx`, `layout.tsx`, `JobMatchClient.tsx` | create | page, route protection, form and results |
| `lib/interview/setupPrefill.ts` | create | pure `parseSetupPrefill(search)` and `buildInterviewHref(role, skills)` |
| `app/mock-interview/page.tsx` | modify | ONLY an effect in the setup form reading `parseSetupPrefill`; no interview-phase change |
| `app/components/Navigation.tsx` | modify | "Job Match" link behind flags |
| `app/components/home/SignedInHome.tsx` + `JobMatchCard.tsx` | modify/create | small link card behind flag |
| `lib/analytics/events.ts` | create | `trackEvent`, `EVENT_NAMES`, `isAnalyticsEnabled` |
| `lib/analytics/funnel.ts` | create | `loadFunnel(now)`, pure `buildFunnel`, `conversion` |
| `lib/auth.ts` | modify | `void trackEvent(id,"signup")` after Google user insert; no other change |
| `app/actions.ts` | modify | `void trackEvent` after `registerUser` insert (not in `createTopic` etc.) |
| `app/api/job-ready/cv/route.ts` | modify | `void trackEvent(userId,"cv_uploaded")` after `saveUserResume` |
| `app/report-card-actions.ts` | modify | track `report_card_shared` after successful upsert |
| `app/daily-practice-actions.ts` | modify | track `daily_practice_answered` after successful completion |
| `app/admin/page.tsx`, `app/admin/data.ts`, `app/admin/components/FunnelSection.tsx` | modify/create | funnel section, cached loader |
| `PRODUCTION_CHECKLIST.md` | create | env var names, flags and defaults, owner actions |
| `FEATURE_FLAGS.md` | modify | document new flags |
| `specs/LAUNCH_PLAN.md` | modify | Day 5 status done and reverted-interview note, done as a task by the developer (not edited by this spec step) |

Explicitly NOT touched: `lib/interview/generator.ts`, `app/interview-actions.ts`, `app/api/interview/start/route.ts`, `lib/interview/store.ts`, and the interview phase of `app/mock-interview/page.tsx`.

## Data Model
- `jobMatches` (one doc per user): `{ _id: string(userId), role: string<=80, level: string<=40, requiredSkills: string[]<=20 (each <=60), matched: {skill, source:"cv"|"topic"}[], gaps: {skill, reason:"missing"|"weak", averageScore?: number}[], plan: string[]<=5 (each <=200), createdAt: Date }`. No JD text, no CV text.
- `analyticsEvents`: `{ userId: string, name: "signup"|"cv_uploaded"|"report_card_shared"|"daily_practice_answered", createdAt: Date }`. Unique index `{userId, name}`.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `analyzeJobDescription(jd: string)` | yes (session) | JD string, 200..8000 chars | `{success, result}` or `{success:false, error, code?}`; order: flag, session, validate, `enforceAiUse(userId,"cv")`, one `generateJsonText`, parse, compute, save |
| `getLatestJobMatch()` | yes | none | saved summary or null |
| `addJobMatchGapsAsTopics()` | yes | none (reads the user's own saved gaps, never client-supplied titles) | `{success, added, skipped}` using `createTopic` |
| `/job-match` | yes (layout) | none | page |
| `/mock-interview?role=&skills=` | yes (existing) | query params | prefilled setup form |

## UI
- `/job-match`: Server Component page renders a client `JobMatchClient` (form state, pending, results). Labelled textarea with live character count (`aria-live="polite"`), submit button (min-h-11), error `role="alert"`. Results: role/level header, "Matched skills" list, "Gaps" list (weak ones tagged), prep plan ordered list, buttons "Add gaps as topics" (min-h-11, disabled when no gaps) and "Start a mock interview for this role" (link, shown only if interview flag on). Mono-safe classes only (no rounded-full on coloured elements, no gradients, no text-slate-500).
- Home: a compact `JobMatchCard` link. Nav: "Job Match" link.
- Admin: `FunnelSection` Server Component with a table for 7 and 30 days (`<table>` with `<caption>`, `scope` headers), no `<nav>`, no rounded-full, no `text-slate-500/600`, no logger or console calls.
- Mock interview setup: prefill only.

## Feature Flag / Env
- `NEXT_PUBLIC_FF_JOB_MATCH` -> `jobMatch.enabled` (default on). Needs `GEMINI_API_KEY` and/or `GROQ_API_KEY`.
- `NEXT_PUBLIC_FF_ANALYTICS` -> `analytics.enabled` (default on). Server-side writes and admin section.
- `NEXT_PUBLIC_FF_NAV_JOB_MATCH` -> `navigation.jobMatch` (default on).
- No new env vars. Document flags in `FEATURE_FLAGS.md`; list all in `PRODUCTION_CHECKLIST.md` (names only).
