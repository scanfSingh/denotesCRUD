# Design: home-signed-in-redesign

## Approach
Split the signed-in page into small client components under `app/components/home/`, composed by `app/page.tsx`. A single `useHomeData` hook (in `lib/home/` pure helpers + a hook in `app/components/home/`) fetches `getTopics`, `getSubjects`, `getTasks` and `getSharedTopics` with `Promise.allSettled`, keeping a per-source status (`loading | ready | error`) so one failing source only degrades its own section/tile (with a Retry that reloads just that source). Pure derivations (recent topics, task counts, shared summary, relative time, initials, first-name, greeting) live in `lib/home/summary.ts` and are unit-tested. Interview data stays inside `InterviewProgressWidget` (it already loads progress + plan); the "Interview average" tile gets its number from a separate `getMyInterviewProgress()` call made by the home data hook only when the tile is flag-enabled (a second cheap read; the widget and tile are independent so either can fail alone). Decision: not sharing state with the widget keeps the widget self-contained and its tests valid.

The page keeps one component, `app/page.tsx`, for guests (assistant mentions removed, nothing else changed) and renders `<SignedInHome />` for authenticated users. The guest page's unused `ragChatEnabled` variable and feature-card entry are deleted. `RagChatMainStage` is deleted after confirming no importer remains; `RagChatWidget` keeps its `pathname === "/"` null return with an updated comment/reason ("the home page deliberately has no assistant", not "main stage replaces it").

Tasks: `OpenTasksCard` uses optimistic update with rollback. On check, the task stays in the list, marked `completed: true` locally, and `toggleTask(id, task.completed)` is awaited (the argument is the task's CURRENT state and the action stores `!completed`, so completing an open task passes `false`); on `{success:false}` or a throw the task is flipped back to `completed: false` and a `role="alert"` message names the task. The Open-tasks count/"done" numbers on the tile update with it (shared state in the hook) and the tile is not re-fetched.

Contributors decision: dropped. The per-sharer list duplicated what the "Shared with you" cards (avatar + name) and the "from N people" tile already show; "People" is folded into the Shared tile caption.

Tile derivations (only existing data):
- Topics: `topics.length`; caption `N subjects` = `getSubjects().length` (singular for 1). If `getSubjects` fails, show the count with no caption.
- Open tasks: `tasks.filter(t => !t.completed).length`; caption `${done} done`. Note `getTasks` includes tasks assigned to the user; documented and accepted (same as /crud).
- Shared with you: total topics across `getSharedTopics()` entries (de-duplicated by topic `_id`); caption `from N people` = distinct `sharedBy`.
- Interview average: mean of `getMyInterviewProgress().trend` scores, 1 decimal, `x.x / 10`; caption `N interviews` = trend length. Not derivable "interview count" beyond scored sessions, so the count means scored interviews (recorded; the widget's "sessions" can differ slightly because it also counts plan sessions).

Relative time: `formatRelativeTime(date, now)` -> "just now", "N min ago", "N h ago", "Yesterday", "N days ago" (< 7), else short date ("Nov 21"). Dates may arrive as `Date` or ISO strings from server actions; helper accepts both and returns "" for invalid.

Theme: the home page remains a self-contained dark canvas (`bg-slate-950` wrapper, unchanged) in dark, light and mono; this matches today's behaviour and avoids a risky re-skin. Rules to keep mono safe: `.mono *` forces `--tw-gradient-from/to` to black, so no `bg-gradient-*` on text-bearing controls or avatars; the primary "New topic" button is a solid `bg-indigo-600` with a `border border-white/20` (the mockup's gradient is approximated by a solid fill plus subtle `shadow`, noted for the reviewer); avatars use solid colours chosen from a fixed palette by name hash. Text pairings: primary text `text-slate-50`, secondary `text-slate-300` (>= 7:1 on slate-950), muted `text-slate-400` (>= 4.5:1; never `text-slate-500` for content text), links `text-indigo-300`. Focus: `focus-visible:ring-2 ring-indigo-400` with `ring-offset-slate-950`. Accent changes from the page's blue to indigo to match the mockup; the rest of the app is unaffected.

Feature-flag decision: no new flag. This is a redesign of an existing page, not a new feature; every new control is gated by the flag of the feature it links to, and the widget keeps `interview.homeProgress`. A dedicated "new home" flag would leave the assistant-bearing layout reachable, contradicting the "no assistant on home" decision, and double the code to maintain. Rollback is by reverting the change.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `app/page.tsx` | modify | Remove `RagChatMainStage`, `ragChatEnabled`, signed-in grid, grouping/avatar helpers, assistant badge/tagline/showcase/feature card; render `<SignedInHome />` when authenticated; guest content otherwise unchanged. |
| `app/components/home/SignedInHome.tsx` | create | Layout (max-w ~1360px, 12-col grid desktop, stacked phone), composes sections, owns data hook. |
| `app/components/home/GreetingRow.tsx` | create | Date, greeting, quick-create buttons with flag gating. |
| `app/components/home/StatTiles.tsx` | create | Four link tiles; horizontal scroll on phone. |
| `app/components/home/ContinueList.tsx` | create | Recent topics list + states. |
| `app/components/home/SharedWithYou.tsx` | create | 3-card grid, `View all`, empty/skeleton/error. |
| `app/components/home/OpenTasksCard.tsx` | create | Checkboxes, optimistic toggle + rollback. |
| `app/components/home/useHomeData.ts` | create | Per-source loading/error/retry state via `Promise.allSettled`. |
| `lib/home/summary.ts` | create | Pure helpers: `getFirstName`, `getGreeting`, `formatRelativeTime`, `getInitials`, `avatarColor`, `recentTopics`, `taskSummary`, `sharedSummary`, `interviewAverage`, `stripHtml`. |
| `app/components/InterviewProgressWidget.tsx` | modify | Restyle to compact card (see UI); add header "Details" link; keep gating/states/links. |
| `app/components/RagChatWidget.tsx` | modify | Update comment/reason for the "/" null return; behaviour unchanged. Keep `OPEN_RAG_CHAT_EVENT` (fix its comment: no home tiles). |
| `lib/useRagChat.ts` | modify | Comment only: drop the main-stage reference. |
| `app/components/RagChatMainStage.tsx` | delete | Unused after this change (only importer was `app/page.tsx`; no tests exist for it). Verify with grep first. |
| `app/__tests__/home-page.test.tsx` | modify | See test.md. |
| `app/components/__tests__/InterviewProgressWidget.test.tsx` | modify | See test.md. |
| `lib/home/__tests__/summary.test.ts` | create | Pure helper tests. |
| `app/components/home/__tests__/*.test.tsx` | create | Section component tests. |
| `app/components/__tests__/RagChatWidget.test.tsx` | create | "/" hidden, other path shown. |
| `FEATURE_FLAGS.md` / `RAG_CHAT_SETUP.md` | modify | Only if they mention the home main stage/assistant tip (grep; update wording). |

## Data Model
None. No new collections, fields or indexes.

## Server Actions / API
No new actions or routes. Existing ones are called as-is (all already check the session via `getCurrentUserId()`).
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getTopics` (app/actions.ts) | yes | none | `Topic[]` (`updatedAt`, `subjectId`) |
| `getSubjects` | yes | none | `Subject[]` (`color`, `title`) |
| `getTasks` | yes | none | `Task[]` |
| `toggleTask` | yes | `taskId, completed` | `{ success, error? }` |
| `getSharedTopics` | yes | none | `SharedTopic[]` |
| `getMyInterviewProgress` (app/interview-progress-actions.ts) | yes | none | `ProgressView` (`trend`) |
| `getMyLearningPlan` (app/interview-learning-plan-actions.ts) | yes | none | `MyLearningPlan` (widget only) |

Calls are skipped (not made) for sections whose flag is off. Note the actions swallow errors and return `[]` on failure (`getTopics` logs and returns `[]`), so "error" states mainly cover thrown/rejected calls; an empty result is shown as empty, never as an error.

## UI
Desktop (>= lg): `max-w-[1360px]`, grid `lg:grid-cols-[minmax(0,1fr)_360px]`, gap 24px. Main column: Continue where you left off, Shared with you. Right column: Open tasks, Interview progress. Stat tiles span full width as a 4-column grid above both columns. Phone: single column in the order greeting, quick-create 2x2 grid, stat tiles in a `overflow-x-auto snap-x` row (each `min-w-[160px]`), Continue, Open tasks, Interview progress, Shared. Use `order-*` only for the phone reordering. All new components are client components (they use state/effects); `app/page.tsx` stays `"use client"`.

- Greeting row: `<h1>` = greeting (the page currently uses `h2`; the page-level heading becomes `h1`), date as `<p>`. Quick-create is a `<nav aria-label="Quick create">` of `<Link>`s; "New topic" primary, others secondary; min-h-11 (44px).
- Stat tiles: each a `<Link>` with `aria-label` like "Topics: 38, 4 subjects"; loading = skeleton; error = "-" plus "Couldn't load" caption.
- Continue list: `<section aria-labelledby>` with `<h2>`; rows are links; subject dot `style={{backgroundColor: subject.color ?? "#64748B"}}` with `aria-hidden` (subject name is also in text, so colour is never the only signal).
- Shared with you: cards are links to `/shared-topics` (replaces the old expandable `role="button"` cards; expand/collapse is dropped: "View all" and the shared page cover it). Description is stripped to plain text (`stripHtml`) so `dangerouslySetInnerHTML` is no longer used on the home page.
- Open tasks: `<ul>` of `<li><label><input type="checkbox"> title</label></li>`; checkbox hit area 44px via padded label.
- Interview progress widget (compact): header row `<h2 id="home-interview-progress">` + "Details" link (`/mock-interview?tab=progress`, shown with progressTracking); big "Latest" score; sparkline = existing `TrendChart` (already `role="img"` + `aria-label="Score trend"`; extend label to include values e.g. "Score trend: 6, 7, 8"); "Revise next" as chips (each a `<Link>` to the matched topic when present, else a plain `<li>` chip); learning-plan row "N of M done" + `role="progressbar"`. "Weakest topics" and the 3-stat grid are dropped from the home card (still on the Progress tab); "View progress"/"Open learning plan" links are kept (footer). Loading/error/partial/empty copy unchanged.
- Colours: see Approach/Theme.
- Mockup-vs-code differences to flag in review: indigo accent via solid fills (mono-safe), no mockup nav.

## Feature Flag / Env
No new flag, no new env vars. Gating uses existing flags: `topics.enabled`, `topics.viewPage`, `notes.tasks`, `audioNotes.enabled`, `social.sharedTopics`, `interview.enabled`, `interview.progressTracking`, `interview.learningPlan`, `interview.homeProgress`. `ragChat.enabled` is no longer read by `app/page.tsx` (the home test mock should still provide it to prove it has no effect). Admin flag overrides flow through `FeatureFlagsProvider` as before.
