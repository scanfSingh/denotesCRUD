# Design: topics-ux-redesign

## Approach
Presentation-only redesign. All data access, mode resolution and server actions stay as they are; the two large views are decomposed into focused components that share small pure helpers, and then re-laid-out to match the approved mockups (`mockups/Main.dc.html`, `ReadOnly.dc.html`, `Mobile.dc.html`).

1. **Extract shared pure logic first** (no behaviour change, unit-tested): `lib/topics/tree.ts` (`buildTree`, `getTopicSubject`, `getBreadcrumb`, `filterTopics`, `getDescendantIds`, `countBySubject` with `"direct" | "inherited"`), `lib/topics/stats.ts` (`computeTopicStats`), `lib/topics/sort.ts` (`sortTopics`, `SortKey`), `lib/topics/text.ts` (`htmlToExcerpt`). These replace the copies inside both views.
2. **Build presentational components** under `app/topics/components/` (listed below) that take data and callbacks as props. They contain no server-action calls.
3. **Rewrite `TopicsEditView` and `TopicsReadView` as thin containers**: they keep today's state, data loading, effects (deep link, `initialAction`, selected-id sync) and all server-action handlers and messages, and compose the new components. The container, not the components, owns every `createTopic/updateTopic/...` call, so behaviour is unchanged by construction.
4. **Header ownership**: each view renders `TopicsHeader` (it has the data for stat chips, selection count and the New topic/Share handlers). `TopicsWorkspace` passes the existing `TopicsModeToggle` element to the view as a `modeToggle: ReactNode` prop, and the separate sticky strip in the workspace is deleted. Workspace still owns mode resolution, lifted `searchQuery`, `activeSubjectFilter`, `selectedTopicId`, `pendingAction`, loading placeholder, `ProtectedRoute` and `Navigation`.
5. **Full width and layout**: no `max-w-7xl`. The page body is a CSS grid filling the viewport below `Navigation` (64px, sticky, z-50). The header is `sticky top-16 z-40`. On `xl` and up, columns are independently scrollable (`h-[calc(100dvh-8rem)]`, 64px nav + 64px header, `overflow-y-auto` per column); below `xl` the page scrolls normally and columns stack. No fixed pixel layout for content; only column widths use fixed bases.

### Breakpoints
| Width | Edit mode | Read-only mode |
| ----- | --------- | -------------- |
| `xl` (>=1280px) | `grid-cols-[300px_minmax(0,1fr)_320px]`: tree, editor, context | `grid-cols-[220px_minmax(0,1fr)_400px]`: rail, grid, reading pane |
| `lg` (1024-1279px) | `grid-cols-[300px_minmax(0,1fr)]`; context column stacks under the editor | `grid-cols-[220px_minmax(0,1fr)]`; reading pane becomes bottom sheet |
| `md` (768-1023px) | one column: subject chips row, tree (collapsible `<details>`-style disclosure button with `aria-expanded`), editor, context | one column: chips row, toolbar, grid (2 columns auto-fill), bottom sheet |
| below `md` (phone) | same as md, header wraps to two rows (title + toggle, then search), 44px targets | per `Mobile.dc.html`: header with toggle and search, chips row, stacked cards, bottom sheet |

The subject rail renders as a vertical list at `lg+` and as a horizontally scrolling chip group (`overflow-x-auto`, `snap-x`) below `lg`; it is one component with responsive classes, not two copies.

## Mockup mapping (every element to a capability)
| Mockup element | Maps to | Decision |
| -------------- | ------- | -------- |
| 64px header, "Topics" title | New `TopicsHeader`; replaces both gradient heroes | Implement. `h1` "Topics" |
| Stat chips: subjects, topics, root, linked | Same four numbers as old hero (`subjects.length`, `topics.length`, topics with no valid parent, topics with `linkedTopics.length > 0`) via `computeTopicStats` | Implement. Mockup Read shows three chips; we show all four in both modes (parity with today). Hidden below `md` as in the phone mockup (documented loss of at-a-glance stats on phone only) |
| Centred search with Cmd+K hint | Lifted `searchQuery`; today's filter (title and description) | Implement. Cmd/Ctrl+K handler is new but trivial (focus the input). Hint badge shows "Ctrl K" on non-Mac (detected in an effect), hidden below `md`. Placeholder "Search topics" (mockup says "and notes"; search covers topics only, so we do not claim notes). Clear button kept |
| Read/Edit segmented toggle | Existing `TopicsModeToggle` restyled into the header; `aria-pressed`; hidden when `topics.viewPage` false | Implement. Visible text "Read" / "Edit"; "Read" carries a visually hidden "-only" so accessible name stays "Read-only". The "Browse only..." hint paragraph is dropped (header space); read-only state is conveyed by the toggle and absence of edit controls |
| Share (n) | Existing `selectedTopicIds` + `ShareTopicsModal` | Implement, Edit only, visible when n>0. `aria-label` "Share N Topic(s)" kept |
| New topic primary button | Existing create flow (`showForm`) | Implement, Edit only; opens the inline editor in create mode |
| Subjects rail with dots and counts | Existing subject tabs (`activeSubjectFilter`, `Subject.color`) | Implement as `SubjectRail`. Counts: Edit = direct (`subjectId === id`), Read = inherited (`getTopicSubject`), Unassigned keeps each mode's current definition. "All topics" shows total |
| "New subject" + | Existing "Add Subject" and subject form modal | Implement (Edit only); icon button with `aria-label="Add Subject"` plus visible label at xl so the existing name keeps matching |
| Section heading "System Design . 14" + Select all | Existing Select All (`handleSelectAll`) | Implement; label toggles "Select all" / "Deselect all" |
| Tree with checkboxes, expand chevrons, child counts, link icon | Existing tree, selection, expansion | Implement as `TopicTree` (shared with Read Tree layout via `selectable` prop) |
| Breadcrumb in editor | `getBreadcrumb` (subject then parent chain then title) | Implement. Subject and ancestor segments are buttons that select that subject/topic (not dead links) |
| Inline editable title, Subject select, Parent select | Existing form fields `title`, `subjectId`, `parentTopicId` and `ParentTopicSelector` | Implement. Title is a labelled text input. Subject is a native `<select>`. Parent keeps `ParentTopicSelector` (moved to its own file, restyled to match; keeps self/descendant exclusion) rather than a native select because it renders a hierarchy |
| RichTextEditor + toolbar | `app/components/RichTextEditor.tsx` | Reuse unchanged. The mockup toolbar is that editor's own toolbar; we do not build a second one |
| Footer: Last saved | `updatedAt` | Implement as "Last updated <locale date/time>"; hidden for a new topic or when `updatedAt` missing. No relative "2 min ago" ticker |
| Footer: Discard | Reset `formData` to the saved topic | Implement (cheap). Disabled unless dirty |
| "Unsaved changes" tag | `isDirty` = form differs from saved topic | Implement. Switching topic or subject while dirty asks `confirm("Discard unsaved changes?")` |
| Footer: Save changes | Existing `handleSubmit` (create vs update) | Implement. Label "Save changes" when editing, "Create topic" when new |
| Linked topics + unlink | `topic.linkedTopics`, `unlinkTopics` | Implement; button `aria-label="Unlink <title>"` and `title="Unlink"` (kept for old test) |
| "Link another topic" search | Existing "link to another topic" select + `linkTopics` | Implement as `LinkTopicSearch` (labelled input plus results listbox, combobox pattern); candidates exclude self and already-linked |
| Sub-topics + Add sub-topic | Topics with `parentTopicId === id`; create flow with prefilled parent | Implement. New subtopic inherits `subjectId` of the parent's effective subject |
| Details: Created, Updated | `createdAt`, `updatedAt` | Implement from existing fields. **Shared with: omitted** (no data; non-goal) |
| Delete topic | Existing `handleDelete` with confirm | Implement; same confirm text and message |
| Read: toolbar Sort | `title`, `updatedAt`, `createdAt` | Implement a native `<select>` labelled "Sort by": Title A-Z (default, matches today's order), Recently updated, Recently created. Missing timestamps sort last. Not persisted. Mockup default "Recently updated" is **not** adopted so the initial order is unchanged |
| Read: Grid/Tree toggle | Existing grid/list `viewMode` and tree sidebar | Implement as `aria-pressed` group. Grid = card grid. Tree = `TopicTree` (non-selectable) in the centre with Expand all / Collapse all and the existing scroll-and-highlight. Old "List" layout is dropped (see proposal non-goals) |
| Read: cards | Existing cards | `TopicCard`: one button; breadcrumb, title (h3), 2-line plain-text excerpt (`htmlToExcerpt`, no raw HTML), subject dot, "N links . M sub-topics". Full HTML and the expand/collapse move to the reading pane |
| Read: reading pane | Existing expanded card content | `ReadingPane`: breadcrumb, h2 title, HTML description (same `dangerouslySetInnerHTML` + `prose dark:prose-invert` approach as today), "Linked Topics" chips (buttons) and Edit button (`onRequestEdit`), Close button. Date footer from `updatedAt ?? createdAt` kept in the pane |
| Phone bottom sheet | `ReadingPane` with sheet classes | Implement with CSS only (`fixed inset-x-0 bottom-0 max-h-[75dvh] overflow-y-auto rounded-t-2xl` below `xl`, static at `xl`). Region role with label "Selected topic", Close button, Escape closes, focus moves to the pane heading on open and returns to the card on close. Not a modal (no focus trap; page behind stays scrollable) |
| Mobile "Open menu" button | `Navigation` already provides the mobile menu | **Omitted**; the page does not add a second menu button |
| Mobile nav / avatar in mockup | `Navigation` | Unchanged |

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/topics/tree.ts` | add | Pure helpers moved out of both views (see Approach) |
| `lib/topics/stats.ts` | add | `computeTopicStats(topics, subjects)` returns `{ subjects, topics, root, linked }` |
| `lib/topics/sort.ts` | add | `SortKey = "title" \| "updated" \| "created"`, `sortTopics` |
| `lib/topics/text.ts` | add | `htmlToExcerpt(html, max)` strips tags/entities, collapses whitespace, truncates with an ellipsis. Pure string logic, no DOM dependency, never returns markup |
| `lib/topics/mode.ts` | unchanged | |
| `app/topics/components/TopicsHeader.tsx` | add | Title, `TopicStatChips`, `TopicSearch`, `modeToggle` slot, optional `actions` slot (Share, New topic). Owns the Cmd/Ctrl+K listener |
| `app/topics/components/SubjectRail.tsx` | add | Props: `subjects`, `counts`, `active`, `onSelect`, `onAddSubject?` (Edit only), `showUnassigned` |
| `app/topics/components/TopicTree.tsx` | add | `role="tree"`; props: `nodes`, `expanded`, `onToggle`, `selectedId`, `onSelect`, `selectable?`, `checkedIds?`, `onCheck?`, `highlightedId?`. Roving tabindex and arrow keys |
| `app/topics/components/EditorPane.tsx` | add | Breadcrumb, title, selects, `RichTextEditor`, sticky footer. Controlled by the container (`formData`, `isDirty`, `onSubmit`, `onDiscard`) |
| `app/topics/components/ParentTopicSelector.tsx` | add (moved) | Moved from `TopicsEditView.tsx` lines 27-216, restyled, logic unchanged |
| `app/topics/components/ContextColumn.tsx` | add | Composes `LinkedTopicsSection`, `LinkTopicSearch`, `SubTopicsSection`, `DetailsSection` (kept in the same file unless it exceeds about 250 lines) |
| `app/topics/components/SubjectPanel.tsx` | add | The existing subject detail panel (title, description, edit, delete, "Topics in this Subject") moved out of the edit view |
| `app/topics/components/SubjectFormModal.tsx` | add | Existing subject form modal (title, description, 10 colours) moved, unchanged behaviour |
| `app/topics/components/TopicCard.tsx`, `CardGrid.tsx` | add | Read-only cards and responsive grid (`grid-cols-[repeat(auto-fill,minmax(240px,1fr))]`) |
| `app/topics/components/ReadToolbar.tsx` | add | Heading with count, Sort select, Grid/Tree toggle, Expand/Collapse all (Tree) |
| `app/topics/components/ReadingPane.tsx` | add | Right pane at xl, bottom sheet below |
| `app/topics/TopicsEditView.tsx` | modify (rewrite as container) | Keeps state/handlers/messages; renders header, rail, tree, editor/subject panel/empty state, context, share modal, banners. Target under 500 lines |
| `app/topics/TopicsReadView.tsx` | modify (rewrite as container) | Keeps data load, deep link, scroll/highlight, filtering; target under 300 lines |
| `app/topics/TopicsWorkspace.tsx` | modify | Remove sticky toggle strip and its `max-w-7xl` wrapper; pass `modeToggle` into views; keep everything else |
| `app/topics/TopicsModeToggle.tsx` | modify | Compact header styling, labels "Read"/"Edit", hint paragraph removed, 44px targets below `md`; keep `role="group"` + `aria-label="Topics mode"` |
| `app/topics/__tests__/*`, `app/topics-view/__tests__/page.test.tsx`, new tests | modify/add | See test.md |
| `FEATURE_FLAGS.md` | modify (one line) | Note that `topics.viewPage` still gates Read-only; no flag added |
| `.claude/skills/denotes-project/SKILL.md` | modify (optional, one line) | Mention `app/topics/components/` and the new `lib/topics/` helpers |
| `app/topics/page.tsx`, `layout.tsx`, `app/topics-view/page.tsx`, `lib/topics/mode.ts`, `app/actions.ts`, `app/components/RichTextEditor.tsx`, `ShareTopicsModal.tsx`, `Navigation.tsx` | unchanged | |

## Data Model
None. Only existing fields are read: `Topic.title/description/linkedTopics/parentTopicId/subjectId/createdAt/updatedAt`, `Subject.title/description/color`. `createdAt`/`updatedAt` may arrive as `Date` or ISO string across the server-action boundary, so formatting goes through `new Date(value)` and skips invalid dates.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| Existing `getTopics`, `getSubjects`, `getTopic`, `createTopic`, `updateTopic`, `deleteTopic`, `linkTopics`, `unlinkTopics`, `createSubject`, `updateSubject`, `deleteSubject` (`app/actions.ts`) | Yes (`getCurrentUserId()`, already user-scoped) | unchanged | unchanged |

No new actions or routes, so no new auth or error-logging surface. Client messages are unchanged: "Topic created/updated/deleted successfully!", "Subject created/updated/deleted successfully!", "Failed to load topics", server `error` strings.

## UI
- Server vs client: `page.tsx` stays a server component; everything under `app/topics/` stays client (state, effects). Pure helpers in `lib/topics/` have no React.
- **Header**: `<header>` with `h1`; chips in a `<ul aria-label="Topic statistics">`; search is `<input type="search">` with a `<label className="sr-only">Search topics</label>`; right side has the toggle and actions. Wraps to two rows below `md`.
- **SubjectRail**: `<nav aria-label="Subjects">` of buttons. Active item has `aria-pressed="true"` (and `aria-current="true"` is not used to avoid a double signal). Colour dot is decorative (`aria-hidden`), the count is part of the button text so existing `getByRole("button", { name: /Math/ })` lookups keep working. Unassigned uses a neutral grey dot.
- **TopicTree**: `ul[role=tree]` / `li[role=treeitem]` with `aria-expanded`, `aria-selected`, children in `ul[role=group]`. One tab stop (roving `tabIndex`); Up/Down move, Right expands or moves in, Left collapses or moves out, Home/End jump, Enter/Space selects. The native checkbox keeps its own label (`aria-label="Select <title>"`) and is deliberately a nested control as in the mockup; clicking it must not select the row.
- **EditorPane**: `<main>`-level region; sections: breadcrumb `nav aria-label="Breadcrumb"`, form with labelled controls, sticky footer (`sticky bottom-0`) holding "Last updated", Discard, Save. Empty state "Select a Topic" (existing text) when nothing is selected and no form is open. With a subject selected and no topic open, the centre shows `SubjectPanel` (existing behaviour).
- **Create flow**: New topic, `?action=new`, and Add sub-topic put `EditorPane` into create mode (heading "New topic", breadcrumb "New topic", save label "Create topic"); the old modal and its "Create New Topic"/"Edit Topic" headings go away.
- **Read-only**: `ReadToolbar` + `CardGrid`/`TopicTree`, `ReadingPane`. Selected card has `aria-pressed="true"` styling; the highlight-and-scroll on deep link and chip click uses the existing ref map and 2s highlight timing.
- **Colours**: keep the existing indigo/purple accent palette (the "same theme") but flat: white/gray surfaces, indigo for primary and selection. Every class pair uses the app's existing tokens: `bg-white dark:bg-gray-800`, page `bg-gray-50 dark:bg-gray-900`, borders `border-gray-200 dark:border-gray-700`, text `text-gray-900 dark:text-white` / `text-gray-600 dark:text-gray-400`, selection `bg-indigo-50 dark:bg-indigo-900/30`, primary `bg-indigo-600 hover:bg-indigo-700` (white text works in both), chips `bg-gray-100 dark:bg-gray-700`, danger `text-red-600 dark:text-red-400`, inputs `bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600`, prose uses `prose dark:prose-invert`. Subject dots use the stored `Subject.color` hex, unchanged in both themes. Mockup hex values (`#4F46E5`, `#F9FAFB`, ...) are not copied; they are mapped to the Tailwind tokens above.
- **Focus and targets**: every control gets `focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900`. Below `md`, controls use `min-h-11 min-w-11` (44px); the desktop sizes can be smaller.
- **Motion**: no new animations beyond existing transitions and the spinner.

## Feature Flag / Env
**No new flag. No new env vars.** Reasoning: the SKILL convention ("every new feature gets a flag") is about new features that add routes or nav entries. This change is a visual re-layout of an existing page with no new route, data or capability, and a second flag would force us to keep both complete layouts (about 1,900 old lines plus the new components) alive, defeating the cleanup. Risk is controlled instead by (a) keeping all handlers and messages in the containers, (b) the existing test suite plus new component tests, and (c) `topics.viewPage` continuing to gate Read-only mode and the toggle; the change is a single revertable commit set. If the owner wants a staged rollout anyway, the cheapest option would be `topics.redesign` (`NEXT_PUBLIC_FF_TOPICS_REDESIGN !== "false"`) that swaps whole containers, but it is not recommended and is not in scope.

Existing: `topics.viewPage` unchanged. localStorage key `denotes.topics.mode` unchanged. No docs beyond the one-line `FEATURE_FLAGS.md` note.
