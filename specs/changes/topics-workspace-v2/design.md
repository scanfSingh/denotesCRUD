# Design: topics-workspace-v2

## Approach
Presentation-only change on top of `topics-ux-redesign`. The containers (`TopicsEditView`, `TopicsReadView`) keep every piece of state, effect, server-action handler and message; only what they render changes. Existing components are adapted in place where the shape survives (`TopicsHeader`, `EditorPane`, `TopicTree`, `ReadingPane`, `ParentTopicSelector`, `SubjectPanel`, `SubjectFormModal`, `TopicsModeToggle`); `ContextColumn` is split and renamed because its parts move to different places.

1. **Navigator** (`TopicNavigator`) replaces `SubjectRail` plus the sidebar block in the Edit view. It owns presentation only: subject picker, subject-options menu, select all, tree slot, stat line, collapse button. The Edit view passes the tree and handlers.
2. **Edit main area**: `EditorPane` becomes a top bar, title, one meta row (Subject, Parent, `LinkedChips`, "+ Link"), a tall `RichTextEditor`, and a slim footer. `InfoDrawer` (from `ContextColumn`) holds sub-topics, details and Delete.
3. **Read**: `TopicList` (new) replaces `CardGrid`/`TopicCard`/`ReadToolbar`; `ReadingPane` becomes `TopicReader` (a rename plus rework: full-height article, Prev/Next, desktop vs full-screen variants). The Read view computes the ordered id list once and uses it for both the list and Prev/Next.
4. **Responsive rendering by hook, not duplicate DOM.** Tests (jsdom) ignore CSS, so anything shown in two places and hidden with `hidden`/`lg:hidden` would appear twice to `getByRole`. A tiny `useIsDesktop()` hook (`window.matchMedia("(min-width: 1024px)")`, defaults to `true` when `matchMedia` is missing or before mount) selects which variant renders (reader dialog vs inline, chips in bottom bar vs article, collapse controls). Layout-only differences (widths, stacking) stay as Tailwind classes.
5. **Pure helpers in `lib/topics/`** (unit-tested): `navigation.ts` (flatten tree order, prev/next ids), `meta.ts` (list meta line), `prefs.ts` (navigator-collapsed storage, safe wrappers).
6. Delete what becomes unused in the same change: `ContextColumn.tsx`, `CardGrid.tsx`, `TopicCard.tsx`, `ReadToolbar.tsx`, `SubjectRail.tsx` and their tests, and `htmlToExcerpt` plus its test if nothing else uses it (check with grep; the developer must not leave dead exports).

### Layout and breakpoints
Fixed-height independent scrolling now starts at `lg` (it was `xl`) because there is only one side column. Offsets: Navigation 64px + header 52px = 116px = `7.25rem`.

| Width | Edit | Read |
| ----- | ---- | ---- |
| `lg` and up (>=1024px) | `grid-cols-[264px_minmax(0,1fr)]`, height `calc(100dvh-7.25rem)`, each column scrolls on its own. Collapsed: `grid-cols-[56px_minmax(0,1fr)]`. Expand editor: `grid-cols-[minmax(0,1fr)]` (navigator not rendered). Info drawer: absolutely positioned 320px panel on the right of the main column (overlays the editor's right gutter, does not reflow text) | `grid-cols-[300px_minmax(0,1fr)]`, same height rule. List column and reader scroll independently. Reader is inline (no dialog) |
| below `lg` | One column: navigator on top (tree disclosure "Hide tree / Show tree", `aria-expanded`, kept from today), then the editor; collapse and expand-editor controls not rendered; Info drawer renders inline under the top bar. Page scrolls normally | One column: list. Choosing a topic opens the full-screen reader (`fixed inset-0 z-[60]`, above `Navigation` z-50) |
| below `md` | Header wraps to two rows (search on its own row) as today; every control `min-h-11 min-w-11` | Same; reader buttons, chips and list items are 44px |

Text widths: editor content `mx-auto w-full max-w-[980px]`; reader article `mx-auto w-full max-w-[860px]`. (Arbitrary `max-w-[...]` is fine for the guard; it only rejects `max-w-7xl` and hex colours.)

## Mockup mapping (every element to a capability)
| Mockup element | Maps to | Decision |
| -------------- | ------- | -------- |
| 52px header, h1, search with ⌘K hint, mode toggle, Share (2), New topic | `TopicsHeader` (stat chips and their prop removed), `TopicsModeToggle`, existing handlers | Implement. Height `md:h-[52px]` (wraps and grows below `md`); search `md:min-h-9` |
| Stat chips -> navigator footer line | `computeTopicStats` | Implement as a `StatLine` text `4 subjects · 38 topics · 9 root · 12 linked` in the navigator/list footer; same numbers and singular rules as the old chips |
| Navigator 264px with subject select and Subject options | `TopicNavigator`; `activeSubjectFilter`, `countBySubject` | Implement. Select value `""` = All, `"unassigned"`, or subject id. Dot of the active subject shown beside the select (native options cannot hold it) |
| "Subject options" (three-dot) button | `handleEditSubject`, `handleDeleteSubject`, add-subject | Implement as a disclosure menu (`aria-haspopup="menu"`, `aria-expanded`, items `role="menuitem"`, Escape/outside click closes, focus returns to the button). Edit mode only |
| "Collapse navigator" chevron | New collapsed state + `lib/topics/prefs.ts` | Implement (lg and up). Collapsed rail 56px with one "Expand navigator" button |
| "Topics" section label with Select all | Existing `handleSelectAll` (filtered topics) | Implement; label toggles Select all / Deselect all |
| Tree with checkboxes, chevrons | `TopicTree` (selectable) | Reuse unchanged except row height (compact `min-h-8` at `md`, 44px below `md`) |
| Editor top bar: breadcrumb, Unsaved changes tag, Info, Discard, Save | `EditorPane`, `isDirty`, handlers | Implement. Save is `type="submit"` inside the form that wraps the whole pane. Mockup label "Save" is **not** adopted: keep "Save changes" / "Create topic" so the accessible names and tests stay; Discard becomes "Cancel" in create mode as today |
| Info button `aria-expanded`/`aria-controls` | `InfoDrawer` open state in `EditorPane` (or the view; see UI) | Implement |
| Mockup formatting toolbar incl. "Expand editor to full width" | `RichTextEditor` toolbar (unchanged) and a new toggle | The mockup's "expand editor" is placed in the top bar next to Info (we cannot add to the RichTextEditor toolbar without touching it). Label "Expand editor" (pressed state: "Show navigator" via `aria-label`, `aria-pressed` true) |
| Title large input | Existing Title input (label "Title") | Reuse, 30px bold at `md` |
| Subject and Parent inline selects | Existing Subject `<select>` and `ParentTopicSelector` | Compact inline variants. Parent stays the custom hierarchical selector (needs descendant exclusion and hierarchy); only styling and a `compact` prop change. Labels "Subject" and "Parent topic" unchanged |
| Linked chip row, ×, "+ Link" | `topic.linkedTopics`, `linkTopics`, `unlinkTopics`, `LinkTopicSearch` | Implement as `LinkedChips`. Chip = open-topic button + `Unlink <title>` button |
| Tall editing area, text max 980px | `RichTextEditor` wrapper | Wrapper class `[&_.ProseMirror]:min-h-[55dvh]` (and larger prose via `[&_.ProseMirror]:text-base`). RichTextEditor file untouched |
| Slim footer "Last updated" | `topic.updatedAt` | Implement; hidden for create or missing date |
| Info drawer: sub-topics, dates, Delete | Old `ContextColumn` sections Sub-topics, Details; `handleAddSubTopic`, `handleDelete` | Implement as `InfoDrawer` |
| Read: list column (title + meta, selected indicator), sort, List/Tree | `TopicList`, `sortTopics`, `TopicTree` | Implement. Meta line from `buildTopicMeta`; selected has `aria-current="true"`, 3px indigo left border and tinted background (not colour alone: also bold weight) |
| Read: reader (breadcrumb, Prev/Next, Edit, 860px, 17px/1.8, dates, linked chips) | `TopicReader`, `getBreadcrumb`, `formatTopicDate` | Implement. Prev/Next buttons named "Previous topic" / "Next topic". Mockup shows "Updated today"; we show an absolute date via `formatTopicDate` (no relative-time ticker) |
| Phone full-screen reader | `TopicReader` (non-desktop variant) | Implement as described in UI. Mockup's own phone header replaces the page header while open |
| Mockup nav bar / avatar | `Navigation` | Unchanged; covered by the reader overlay on phone |
| Mockup Subject select lacks "Unassigned" | Existing "Unassigned" filter | Kept as an option (not in the mockup sample) |

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/topics/navigation.ts` | add | `flattenTreeIds(nodes: TopicNode[]): string[]` (depth-first, ignoring expansion) and `getAdjacentIds(orderedIds: string[], currentId: string \| null): { prev: string \| null; next: string \| null }` (both null when current is absent) |
| `lib/topics/meta.ts` | add | `buildTopicMeta(topic, allTopics, subjects): string`: parts = immediate parent title, else subject title (via `getTopicSubject`); then "N link(s)" if >0; then "N sub-topic(s)" if >0; joined with " · " |
| `lib/topics/prefs.ts` | add | `NAV_COLLAPSED_KEY = "denotes.topics.navCollapsed"`, `readNavCollapsed(): boolean`, `writeNavCollapsed(v: boolean)`; try/catch like `TopicsWorkspace` storage helpers; stores `"1"`/`"0"` |
| `lib/topics/text.ts` | modify | Remove `htmlToExcerpt` (only `TopicCard` used it) if grep confirms; keep `formatTopicDate` |
| `lib/topics/tree.ts`, `stats.ts`, `sort.ts`, `mode.ts` | unchanged | |
| `app/topics/components/useIsDesktop.ts` | add | `useIsDesktop(): boolean` via `matchMedia("(min-width: 1024px)")` with change listener; `true` when unsupported |
| `app/topics/components/TopicNavigator.tsx` | add | Replaces `SubjectRail`. Props: `subjects`, `counts`, `active`, `onSelect`, `showUnassigned`, subject-options callbacks (`onAddSubject`, `onEditSubject?`, `onDeleteSubject?`; menu rendered only when `onAddSubject` is passed, i.e. Edit), `collapsed`, `onCollapsedChange`, `stats`, `children` (tree/list slot), `selectAll` slot props (`label`, `onClick`, `visible`) for Edit |
| `app/topics/components/SubjectRail.tsx` + test | delete | Replaced |
| `app/topics/components/StatLine.tsx` | add | Renders the one-line stats text; used by navigator and list column |
| `app/topics/components/TopicsHeader.tsx` | modify | Remove `stats` prop and chips list, 52px height; keep search, Cmd/Ctrl+K, slots |
| `app/topics/components/EditorPane.tsx` | modify | New structure (top bar, title, meta row, tall editor, slim footer); takes `onLink`, `onUnlink`, `onSelectTopic`, `linkCandidates`-derived data from `topics`, `drawer` state, `navHidden`/`onToggleNavHidden` |
| `app/topics/components/LinkedChips.tsx` | add | Chips, unlink buttons, "+ Link" disclosure hosting `LinkTopicSearch` |
| `app/topics/components/LinkTopicSearch.tsx` | add (moved) | Moved out of `ContextColumn.tsx`; logic unchanged; gains optional `autoFocus` and `onClose` (Escape) props |
| `app/topics/components/InfoDrawer.tsx` | add (from `ContextColumn`) | Sections Sub-topics (list, Add sub-topic) and Details (Created, Updated, Delete topic). Heading "Topic info" with `tabIndex={-1}`, Close button |
| `app/topics/components/ContextColumn.tsx` + test | delete | Replaced by `InfoDrawer`, `LinkedChips`, `LinkTopicSearch` |
| `app/topics/components/ParentTopicSelector.tsx` | modify | Optional `compact` prop (smaller trigger); logic unchanged |
| `app/topics/components/TopicList.tsx` | add | List of item buttons; props: `topics` (ordered), `allTopics`, `subjects`, `selectedId`, `highlightedId`, `onSelect` |
| `app/topics/components/CardGrid.tsx`, `TopicCard.tsx`, `ReadToolbar.tsx` | delete | Card grid dropped |
| `app/topics/components/ListControls.tsx` | add | Sort select, "Layout" group (List view / Tree view), Expand all / Collapse all (tree), count line |
| `app/topics/components/TopicReader.tsx` | add (replaces `ReadingPane.tsx`, which is deleted) | Props: `topic`, `topics`, `subject?`, `prevId`, `nextId`, `onPrev`, `onNext`, `onClose`, `onRequestEdit`, `onSelectTopic`, `onSelectSubject`. It picks its desktop or dialog variant itself via `useIsDesktop` |
| `app/topics/components/ReadingPane.tsx` + test | delete | |
| `app/topics/components/SubjectPanel.tsx`, `SubjectFormModal.tsx`, `TopicTree.tsx`, `styles.ts` | unchanged (TopicTree: row sizing only if needed) | |
| `app/topics/TopicsEditView.tsx` | modify | Same state and handlers. Changes: remove `ContextColumn` and the right aside; new two-column grid; `navCollapsed` (from prefs), `navHidden`, `drawerOpen` state; `handleRailSelect` no longer clears the open topic, so no `confirmDiscard` on subject change (`handleSubjectFilterChange`); main area shows `SubjectPanel` only when a real subject filter is active and nothing is open; footer stat line; `onAddSubject` etc. wired to the options menu |
| `app/topics/TopicsReadView.tsx` | modify | Same data load, deep link, highlight timer. New: ordered ids, prev/next handlers, list/reader composition, phone reader open state, live region |
| `app/topics/TopicsHeader` callers | modify | Views stop passing `stats` to the header and pass it to the navigator/list instead |
| `app/topics/TopicsWorkspace.tsx`, `TopicsModeToggle.tsx`, `page.tsx`, `layout.tsx` | unchanged | `TopicsModeToggle` already has the right shape |
| `app/topics/__tests__/*`, `app/topics/components/__tests__/*` | modify/add/delete | See test.md, including the changed selector list |
| `.claude/skills/denotes-project/SKILL.md` | modify (one line) | Mention the new `lib/topics/` helpers (`navigation`, `meta`, `prefs`) in the Layout bullet |
| `FEATURE_FLAGS.md`, `app/actions.ts`, `lib/featureFlags.ts`, `RichTextEditor.tsx`, `ShareTopicsModal.tsx`, `Navigation.tsx` | unchanged | |

## Data Model
None. No new fields. Only existing `Topic` and `Subject` fields are read. One new browser-local preference: localStorage key `denotes.topics.navCollapsed` (`"1"` or `"0"`), read after mount to avoid hydration mismatch, written on change, errors swallowed.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| Existing `getTopics`, `getSubjects`, `getTopic`, `createTopic`, `updateTopic`, `deleteTopic`, `linkTopics`, `unlinkTopics`, `createSubject`, `updateSubject`, `deleteSubject` in `app/actions.ts` | Yes (`getCurrentUserId()`, user-scoped) | unchanged | unchanged |

No new actions or routes, so no new auth or logging surface. Messages unchanged ("Topic created/updated/deleted successfully!", "Subject created/updated/deleted successfully!", "Topics linked/unlinked successfully!", "Topics shared successfully!", "Failed to load topics", server `error` strings).

## UI
All of `app/topics/` stays client components (`page.tsx` stays a server component).

**Header**: `<header className="sticky top-16 z-40 ...">`, one row at `md+`: h1, centred search, toggle, actions. No chips.

**TopicNavigator** (`<aside aria-label="Topic navigator">`):
- Top row: `<label>` "Subject" (sr-only) + `<select>`; "Subject options" button (Edit only, menu below it); "Collapse navigator" button (`lg+`, `aria-expanded={true}`, `aria-controls` the panel id).
- Body: `children` (Edit: section heading "Topics · n" with Select all and the below-lg Show/Hide tree disclosure, then the tree or loading/empty states; Read: list controls then list/tree).
- Footer: `StatLine`.
- Collapsed: `<aside aria-label="Topic navigator">` 56px wide containing only the "Expand navigator" button (`aria-expanded={false}`). After toggling, focus moves to the counterpart button (effect keyed on the collapsed state, skipped on first mount).
- Read mode uses the same component without the options menu and collapse control (`collapsible={false}`), with `aria-label="Topic list"`.

**Subject options menu**: button + `<div role="menu">` with `role="menuitem"` buttons; ArrowDown/Up move, Escape closes and refocuses the trigger, outside mousedown closes. Items: "Add Subject" (opens `SubjectFormModal` via existing state), "Edit subject" and "Delete subject" (only when a real subject is selected; call existing `handleEditSubject`/`handleDeleteSubject` on the selected subject).

**EditorPane** (wraps everything in `<form>`):
1. Top bar (`flex flex-wrap items-center gap-2 border-b`): `nav aria-label="Breadcrumb"`, "Unsaved changes" `role="status"` tag (amber, `dark:` pair), right group: Info button (`aria-expanded`, `aria-controls={drawerId}`, existing topic only), Expand editor toggle (`aria-pressed`, `lg+` only, via `useIsDesktop`), Discard/Cancel, Save.
2. Body `mx-auto w-full max-w-[980px] px-4 md:px-8`: Title input; meta row (`flex flex-wrap items-center gap-2`): Subject select and Parent selector (compact, each with a visible label), separator, "Linked:" label, `LinkedChips`; then the editor wrapper (`role="group" aria-labelledby` Description label, label kept sr-only now) with the tall class.
3. Footer: slim `Last updated ...` line (non-sticky, small text).
4. `InfoDrawer` is rendered by the view as a sibling of the form's content inside a `relative` main column (it must not be inside the `<form>`, so its Delete and Add sub-topic buttons are not form buttons; all buttons there are `type="button"` regardless).

**Info drawer focus management**: on open, `useEffect` focuses the drawer heading (`tabIndex=-1`); on close (Info button, Close button, Escape handled on the drawer element and on `document` while open), focus returns to the Info button. Open state persists across topic switches within the session and resets when the editor unmounts or when creating. `hidden` attribute while closed so `aria-controls` always resolves.

**TopicList / Read**: list items are `<button type="button" data-topic-id aria-current={selected ? "true" : undefined}>`, 44px at phone, compact at `md+`. The highlight (deep link/chip, 2s) is the existing ring style. Tree view reuses `TopicTree` (non-selectable, `ariaLabel="Topic tree"`).

**TopicReader**:
- Desktop (`useIsDesktop() === true`): `<section aria-label="Selected topic">` (region name kept so old queries still work) in the main column. Top bar: breadcrumb (`nav aria-label="Parent topics"` retained for ancestors, preceded by subject text/button), right group Previous topic, Next topic, Edit. Article: h2 title (`tabIndex=-1`, used as focus target), dates line, description, "Linked topics" section of chips. No Back or Close. Nothing selected: placeholder "Select a topic to read it here." with `role="status"`.
- Non-desktop: same content in `<div role="dialog" aria-modal="true" aria-label="Topic reader" className="fixed inset-0 z-[60] flex flex-col bg-white dark:bg-gray-900">`. Header: Back button (`aria-label="Back to topics"`), breadcrumb truncated, Edit. Scrollable article. Bottom bar: Previous topic, horizontally scrolling linked chips, Next topic. On open: remember `document.activeElement`, move focus to the h2; Tab/Shift+Tab loop within the dialog (small `onKeyDown` trap on the dialog); Escape and Back call `onClose`, then focus returns to the remembered list item (existing `findElement(id)?.focus()` approach). Body scroll locked while open (`document.body.style.overflow`, restored on close/unmount).
- Prev/Next on desktop do not take focus; selecting from the list on desktop does not move focus (list keeps focus). Chips in the reader on desktop select and scroll to the topic in the list (highlight 2s) and keep focus on the chip's replacement area: focus moves to the reader heading only for the non-desktop dialog.
- Live region `<p role="status" className="sr-only">` in the Read view: `Showing {title}`.
- Typography: `prose dark:prose-invert max-w-none`, with `text-[17px]` and `leading-[1.8]` forced on the prose container (Tailwind typography sets its own size on `.prose`, so use important modifiers `text-[17px]! leading-[1.8]!` and verify in the built CSS); headings follow prose defaults.

**Colours**: same tokens as before (see `topics-ux-redesign` design). New surfaces: tag `bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200`; chips `bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300`; selected list item `border-l-[3px] border-indigo-600 dark:border-indigo-400 bg-indigo-50 dark:bg-indigo-900/30`; drawer `bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 shadow-lg`; reader `bg-white dark:bg-gray-900`. Mockup subject-tinted chip colours (cyan, purple) are not reproduced: all chips use the indigo token pair. No hex in class names. The guard test auto-includes new files in `components/`.

**Selector/behaviour changes the tests must absorb** (full list in test.md): subject buttons become a select; Grid/card elements become a list; `Topic statistics` list becomes a text line; `Topic context` aside gone; ContextColumn sections move; `Selected topic` region no longer has Close on desktop.

## Feature Flag / Env
**No new flag. No new env vars.** Confirmed, same reasoning as `topics-ux-redesign`: this is a visual re-layout of an existing page that adds no route, data or capability, and a flag would force us to keep the v1 layout components (`ContextColumn`, `CardGrid`, `ReadingPane`, `SubjectRail`) alive next to the v2 ones, which defeats the requested cleanup. The SKILL.md "every new feature gets a flag" rule targets new features with routes or nav links; neither exists here. Risk is handled by keeping all handlers and messages in the containers, updating the test suite, and shipping as one revertable change. `topics.viewPage` continues to gate Read mode and the toggle. The only new persisted item is the localStorage key `denotes.topics.navCollapsed`, documented here (no env or docs file change needed).
