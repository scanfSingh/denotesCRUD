# Proposal: topics-ux-redesign

## Problem Statement
The merged Topics page (`/topics`, from `merge-topics-view-modes`) still looks like two old pages stapled together. Each mode renders its own tall indigo-to-purple gradient hero (about 200px of stats before any content), a separate sticky mode-toggle strip sits above that, and everything is capped at `max-w-7xl` (1280px) so wide screens waste both margins. Subjects are a wrapping tab row, Edit mode shows one topic at a time in a narrow panel next to a tree, and Read-only mode buries the reading experience inside expandable cards. The result is lots of chrome, little content, and a cramped editor.

The user asked for a redesign "on the same theme" that "uses space properly". A mockup was reviewed and approved (kept in `mockups/`). This change implements it with no behaviour loss.

## Goals
- Replace the hero and the separate toggle strip with one compact 64px in-page header: title, inline stat chips, centred search, Read/Edit segmented toggle, and (Edit only) Share (n) and New topic.
- Use the full viewport width (no `max-w-7xl`) with a fixed-purpose column layout that wraps and stacks below desktop widths.
- Subjects become a left rail with colour dots and counts (replaces the tab row), including a "New subject" button in Edit.
- Edit mode: three columns. Tree with multi-select and Select all, then an inline editor (breadcrumb, title, Subject and Parent selects, RichTextEditor, footer with Discard and Save), then a context column (Linked topics, Sub-topics, Details with Delete).
- Read-only mode: subject rail, a toolbar (sort, grid/tree toggle) with a responsive card grid, and a reading pane for the selected card with an Edit button and linked-topic chips.
- Phone: compact header, horizontally scrolling subject chips, stacked cards, selected topic in a bottom sheet with Edit.
- Split the 1,200-line and 680-line views into focused components.
- Keep every existing capability and behaviour (see Background inventory), keep dark mode working, and preserve or improve accessibility.

## Non-Goals
- No change to server actions, data model, Mongo collections or API routes.
- No change to mode resolution, `?mode`, `?topicId`, `?action=new`, localStorage key, the `/topics-view` redirect, or the `topics.viewPage` flag semantics.
- No change to `/shared-topics`, `ShareTopicsModal` internals, `RichTextEditor` internals (its own toolbar is reused as-is; the mockup's formatting toolbar is the editor's existing toolbar, restyled only if it already accepts classes), or `Navigation`.
- Mockup items that have no data today are **omitted** (never invented):
  - "Shared with" in Details: `Topic` carries no per-topic share data and no new query is added.
  - The "unread/last opened" style sorts: no such data. Only sorts backed by `title`, `createdAt`, `updatedAt` are offered.
  - Per-subject edit/delete controls inside the rail rows (the existing subject detail panel keeps this job, see design).
  - Mobile-specific Edit-mode layout beyond "stacks" (the mockup shows phone Read-only only).
  - Persisting sort or layout choice across sessions (session state only).
  - The old Read-only "List" card layout as a third option: the mockup offers Grid and Tree, and the card grid collapses to a single column on narrow widths, which covers what List was for. Flagged for the reviewer as a deliberate, mockup-driven consolidation.
- Mockup items implemented cheaply with existing data (see design "Mockup mapping"): Last saved (from `updatedAt`), Discard, unsaved indicator, Created/Updated in Details, sort options, grid/tree toggle, the Cmd/Ctrl+K shortcut, link search.
- No new feature flag (reasoning in design.md).

## Acceptance Criteria
- [ ] `/topics` in both modes no longer renders the gradient hero or the separate sticky mode-toggle strip; a single header (about 64px tall on desktop) shows "Topics" (h1), stat chips, the search, and the mode toggle.
- [ ] Stat chips show subjects, topics, root and linked counts with the same values as the old hero stats (Subjects, Total Topics, Root Topics, With Links) in each mode.
- [ ] No element in the topics page content is capped at `max-w-7xl`; at 1440px the page content spans the full viewport width.
- [ ] The mode toggle is a `role="group"` labelled "Topics mode" with two real buttons (visible "Read" and "Edit"; the first keeps the accessible name "Read-only") carrying `aria-pressed`; it is hidden when `topics.viewPage` is false. Switching modes keeps search text, the active subject and the selected topic, updates `?mode=` with `router.replace`, and writes localStorage (all as before).
- [ ] The search input has an associated visible-or-sr-only label, filters exactly as before (title and description, case-insensitive), has a clear button, and focuses on Cmd+K / Ctrl+K without breaking other shortcuts or typing in other inputs.
- [ ] Share (n) and New topic appear in the header only in Edit mode; Share is shown/enabled only when at least one topic is selected, its accessible name stays "Share N Topic(s)", and it opens the existing share modal with the selected ids. No Share, New topic, checkboxes, Edit/Delete/Link/Unlink or form controls exist in Read-only mode except the single per-topic "Edit" button.
- [ ] Subjects render as a left rail (a horizontally scrolling chip row on phone widths) with colour dot, name and count. "All", each subject and "Unassigned" are real buttons with `aria-pressed`/`aria-current`. Edit counts are direct-subject only; Read-only counts include inherited subject (as today). "New subject" appears only in Edit and opens the existing subject form.
- [ ] Subject create, update and delete work as before with the same success/error messages and confirm prompts; selecting a subject in Edit shows the existing subject detail panel (edit, delete, topics in this subject).
- [ ] Edit mode at xl width and above shows three columns (left: rail plus tree; centre: editor; right: context). Between lg and xl the context column stacks under the editor; below lg everything stacks in one column. No horizontal page scroll at 320px.
- [ ] The Edit tree uses tree semantics (`role="tree"`, `treeitem`, `aria-expanded`, `aria-selected`, `group` for children), supports arrow-key navigation and Enter/Space to select, has a labelled checkbox per row ("Select <title>"), a Select all / Deselect all button, and linked-topic indicator. Selecting rows and sharing behave as before.
- [ ] Creating a topic (New topic, `?action=new`, Add sub-topic) and editing a topic happen in the inline editor pane (no modal) with labelled Title, Subject and Parent topic controls, the existing `RichTextEditor`, breadcrumb, and a sticky footer with Discard and Save. Success and error messages are unchanged ("Topic created successfully!", "Topic updated successfully!", server error text).
- [ ] The editor shows "Unsaved changes" and enables Discard only when the form differs from the saved topic; Discard resets the form; switching topic while dirty asks for confirmation.
- [ ] The footer shows "Last updated <date>" only when the topic has `updatedAt`; Details shows Created and Updated only from `createdAt`/`updatedAt`; there is no "Shared with" row.
- [ ] The context column lists linked topics (click selects it, unlink button with accessible name "Unlink <title>"), offers a link search that lists unlinked, non-self topics and links on pick, lists sub-topics with "Add sub-topic" (opens the create form with that parent prefilled), and has "Delete topic" (same confirm and message as today). Parent selection excludes the topic itself and its descendants as today.
- [ ] Read-only centre shows a toolbar with a Sort control (Title A-Z, Recently updated, Recently created) and a Grid/Tree toggle (`aria-pressed`), a results count ("Showing X of Y topics"), and either a responsive card grid or the tree with Expand all / Collapse all.
- [ ] Each Read-only card is one real button showing breadcrumb, title, plain-text excerpt, subject badge/dot and "N links · M sub-topics"; selecting one opens the reading pane (right column at xl, bottom sheet below xl and on phone) with breadcrumb, title, full HTML description, Edit button, Close button and linked-topic chips. Clicking a chip selects and scrolls to that topic, as the old chips did. Edit switches to Edit mode with that topic selected.
- [ ] Deep links still work in both modes: `?topicId=` selects (and in Read-only scrolls to/highlights) the topic, unknown ids are ignored, `?action=new` opens Edit with the create form, `/topics-view` still redirects.
- [ ] Empty, loading and "no results" states exist for both modes (including "Clear search"), with unchanged intent.
- [ ] Every colour introduced has a `dark:` counterpart; the page is readable in dark mode and no light-only background remains.
- [ ] Accessibility: all interactive elements are native buttons/inputs/links, visible `focus-visible` rings, every input labelled, icon-only buttons have `aria-label`, and on viewports below `md` every tappable control (toggle, chips, cards, sheet buttons, unlink, checkboxes' hit area) is at least 44x44px.
- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` pass; existing tests are updated only where selectors listed in test.md change.

## Background
Current structure (verified):
- `app/topics/page.tsx` (server, Suspense) renders `app/topics/TopicsWorkspace.tsx` (client): `ProtectedRoute` + `Navigation`, mode resolution via `lib/topics/mode.ts`, lifted `searchQuery`, `activeSubjectFilter`, `selectedTopicId`, a sticky bar containing `TopicsModeToggle.tsx` (group "Topics mode", buttons "Read-only" / "Edit", hint text in view mode).
- `app/topics/TopicsEditView.tsx` (1208 lines): gradient hero with four stats, sticky subject tab row (direct-subject counts, Unassigned, "Add Subject"), left sidebar (search, "New Topic", Select All, "Share N Topic(s)", checkbox tree), main panel (subject detail panel, or topic detail with linked topics, unlink, "link to another topic" select, edit/delete), modals for topic form and subject form, `ShareTopicsModal`, success/error banners. Local `buildTree`, `getTopicSubject`, `ParentTopicSelector` (custom selector, lines 27-216).
- `app/topics/TopicsReadView.tsx` (680 lines): gradient hero with stats and search, subject tabs (inherited-subject counts, Unassigned), sidebar tree with grid/list toggle and Expand All / Collapse All, expandable cards with HTML description, linked chips that scroll/highlight, and an Edit button calling `onRequestEdit`.
- `lib/topics/mode.ts` holds `parseMode`, `resolveMode`, `buildTopicsHref`, storage key. `lib/topics/tree.ts` does not exist; `buildTree`/`getTopicSubject` are still duplicated in both views.
- `Navigation` is `sticky top-0 z-50`, 64px (`h-16`). Dark mode is class-based (`dark:` variants everywhere; some pages also use a `mono:` variant, which the topics views do not use today).
- `Topic` has `title`, `description` (HTML), `linkedTopics`, `parentTopicId`, `subjectId`, `createdAt`, `updatedAt`; `Subject` has `title`, `description`, `color`, timestamps (`app/actions.ts`).
- Tests: `app/topics/__tests__/{TopicsEditView,TopicsReadView,TopicsWorkspace}.test.tsx`, `app/topics-view/__tests__/page.test.tsx`, `lib/topics/__tests__/`.
- Flags: `topics.viewPage` (`NEXT_PUBLIC_FF_TOPICS_VIEW`) already gates Read-only mode and the toggle.
