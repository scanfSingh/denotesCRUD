# Proposal: merge-topics-view-modes

## Problem Statement
Topics are split across two near-duplicate pages with separate nav entries: `/topics` ("Topics", full CRUD) and `/topics-view` ("View", read-only browse). Both load the same `getTopics()`/`getSubjects()` data, both implement the same tree, search, subject tabs and breadcrumbs, and users must hop between two tabs to browse and then edit. Merge them into one Topics page with two modes: **Edit** and **Read-only**.

## Goals
- One page, `/topics`, with a clear Edit / Read-only mode toggle and a single "Topics" nav entry.
- Edit is the default mode (decision by the user: Edit, not Read-only, so existing `/topics` users see no change and the primary create/edit workflow stays one step away); the chosen mode is shareable via the URL (`?mode=view|edit`) and remembered per browser (localStorage) when the URL has no `mode`.
- No capability of either page is lost (see Background for the full inventory).
- `/topics-view` keeps working: it redirects to `/topics?mode=view`, forwarding `topicId`.
- Existing deep links are updated to the new URL, and a `topicId` deep link works in both modes: "Revise next" / "Open topic" links in `app/mock-interview/ProgressPanel.tsx`, `app/mock-interview/LearningPlanPanel.tsx` and `app/components/InterviewProgressWidget.tsx`. The RAG source URLs (`/topics?topicId=...`, `lib/rag/notesLoader.ts`) and the PWA shortcut (`/topics?action=new`) start working too.
- Feature flags and docs are tidied up to match.

## Non-Goals
- No change to server actions, data model or Mongo collections. No new server code.
- `/shared-topics` stays a separate page and nav entry. It is already read-only, and the merged page only ever shows the signed-in user's own topics (`getTopics()` is scoped by `userId`), so topics shared with the user are never editable here.
- No visual redesign. Each mode keeps its current look (the Edit layout and the Read-only layout), apart from the shared toggle bar.
- No unification of the small behavioural differences between the pages (for example Edit's subject-tab counts use a topic's direct subject, Read-only's use the inherited subject). Preserve each mode's current behaviour.
- No new database-level read-only enforcement. Read-only is a UI mode. Mutation security remains the existing per-user scoping in `app/actions.ts`.
- No new feature flag for the merge itself (see design.md).

## Acceptance Criteria
- [ ] `/topics` shows a mode toggle with two options, "Read-only" and "Edit", and the active option is visibly and programmatically indicated (`aria-pressed`).
- [ ] With no `mode` query param and no stored preference, `/topics` opens in Edit mode.
- [ ] `/topics?mode=edit` opens Edit mode and `/topics?mode=view` opens Read-only mode; any other `mode` value is ignored and falls back to the stored preference, then to Edit.
- [ ] A valid `mode` in the URL takes precedence over the stored preference.
- [ ] Clicking the toggle switches mode without a full page reload, updates the URL `mode` param (replace, not push), keeps other params, and stores the choice in localStorage; with no URL `mode`, the stored preference is used on the next visit.
- [ ] Switching mode keeps the search text, the active subject tab and the selected topic.
- [ ] Neither view mounts, nor fetches data, before the mode is resolved (no flash of the wrong mode).
- [ ] In Read-only mode there is no way to create, edit, delete, link, unlink or share a topic or subject: no New Topic / Add Subject / Edit / Delete / Link / Unlink / Share buttons, no selection checkboxes, no form modals.
- [ ] Read-only mode keeps every former `/topics-view` capability: stats, search with clear, subject tabs (inherited subject) with counts and Unassigned, grid/list toggle, tree with scroll-to-and-highlight, Expand All / Collapse All, expandable cards, parent breadcrumb, subject badge, linked-topic chips that scroll to the target, footer date, results count, empty states.
- [ ] Edit mode keeps every former `/topics` capability: stats, subject tabs with counts and Unassigned, Add Subject, subject create/edit/delete, subject detail panel, topic create/edit/delete with rich-text description, subject select and parent-topic selector, link/unlink topics, search, tree with checkboxes, Select All, Share modal, success/error alerts, loading and empty states.
- [ ] A topic card or detail panel in Read-only mode offers an "Edit" action that switches to Edit mode with that topic selected.
- [ ] `/topics?topicId=<id>` selects that topic (and scrolls to it in Read-only mode) in either mode; an unknown or not-owned id is ignored without error.
- [ ] `/topics?action=new` opens Edit mode with the Create Topic form open (the PWA shortcut now works).
- [ ] `/topics-view` redirects to `/topics?mode=view`, and `/topics-view?topicId=<id>` redirects to `/topics?mode=view&topicId=<id>`.
- [ ] The nav (desktop and mobile) has a single "Topics" entry pointing to `/topics` and no "View" entry; the home-page quick-action "View" tile is removed.
- [ ] The three "Open topic" links (ProgressPanel, LearningPlanPanel, InterviewProgressWidget) point to `/topics?mode=view&topicId=<matchedTopic.id>`.
- [ ] `NEXT_PUBLIC_FF_TOPICS_VIEW=false` (`topics.viewPage`) turns the page into Edit-only: no toggle is shown, `mode=view` is ignored, and the redirect target is `/topics`. The legacy `navigation.topicsView` flag is removed.
- [ ] `/topics-view` is removed from `app/sitemap.ts`; `FEATURE_FLAGS.md`, `docs/LLD.md`, `.claude/skills/denotes-project/SKILL.md` and the RAG docs/script examples no longer reference the old page as a separate route.
- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` pass.

## Background
Explored files (all verified to exist):
- `app/topics/page.tsx` (1169 lines, client): "Topic Manager". Hero with stats (subjects, total, root, with links); sticky subject tabs (All, per subject with direct-subject counts, Unassigned, Add Subject); sidebar with search, New Topic, Select All, Share N, and a checkbox tree; main panel shows the selected subject (edit/delete, topics list), the selected topic (subject badge incl. inherited, parent path breadcrumb, rich description, linked topics with unlink, "link to another topic" select, edit/delete) or an empty state; modals for topic form (title, `RichTextEditor`, subject select, `ParentTopicSelector`) and subject form (title, description, 10 colors); `ShareTopicsModal`; success and error banners. Wrapped in `ProtectedRoute` + `Navigation`. It reads no URL params today, even though `lib/rag/notesLoader.ts` links to `/topics?topicId=` and `public/manifest.json` has `/topics?action=new`.
- `app/topics-view/page.tsx` (628 lines, client): "Knowledge Base". Hero with stats and search; subject tabs (only when subjects exist; inherited-subject counts; Unassigned); sidebar tree with grid/list toggle, Expand/Collapse All; cards with breadcrumb, subject badge, HTML description (clamped until expanded), linked-topic chips, date; results count; empty states. Also wrapped in `ProtectedRoute` + `Navigation`.
- Both pages use `getTopics()` / `getSubjects()` from `app/actions.ts` (scoped by user; `getTopic()` is also scoped), and duplicate `buildTree`, `getTopicSubject` and filter logic.
- Layouts `app/topics/layout.tsx` and `app/topics-view/layout.tsx` only set metadata.
- Nav: `app/components/Navigation.tsx` pushes "Topics" (`navFlags.topics && topics.enabled`) and "View" (`navFlags.topicsView && topics.viewPage`). `isActive` is exact `pathname` match, so `/topics?mode=...` highlights correctly. Home page `app/page.tsx` has quick-action tiles for both.
- Flags in `lib/featureFlags.ts`: `topics.enabled`, `topics.sharing`, `topics.viewPage` (`NEXT_PUBLIC_FF_TOPICS_VIEW`), `navigation.topics`, `navigation.topicsView` (`NEXT_PUBLIC_FF_NAV_TOPICS_VIEW`). Documented in `FEATURE_FLAGS.md`. The admin dashboard lists flags derived from the static object (`listToggleableFlags`), and DB flag docs are merged over defaults (`mergeWithDefaults`), so removing a key is safe.
- Links to `/topics-view` today: ProgressPanel (`app/mock-interview/ProgressPanel.tsx:134`), LearningPlanPanel (`app/mock-interview/LearningPlanPanel.tsx:196`), InterviewProgressWidget (`app/components/InterviewProgressWidget.tsx:188`), their tests, `app/page.tsx:434`, `app/sitemap.ts`, docs (`RAG_CHAT_SETUP.md`, `scripts/ingest-rag-content.js` comment, `docs/LLD.md`, SKILL.md, admin placeholder text in `app/admin/page.tsx:444`). `matchedTopic` already carries `{ id, title }` (`lib/interview/progress.ts`), so deep links need no new data.
