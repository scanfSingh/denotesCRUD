# Test Plan: topics-ux-redesign

## Coverage Map
Criteria are numbered in the order they appear in `proposal.md`.

| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | No hero, no separate toggle strip; single header with h1, chips, search, toggle | Edit and Read render a `banner`/header containing heading "Topics" level 1, the toggle group and the search; no element with the old hero text ("Total Topics" subtitle layout) and no strip wrapper | `app/topics/__tests__/TopicsWorkspace.test.tsx`, `app/topics/components/__tests__/TopicsHeader.test.tsx` | `@/app/actions`, `next/navigation`, `next-auth/react`, Navigation, RichTextEditor, ShareTopicsModal (as today) |
| 2 | Stat chips values | `computeTopicStats` returns subjects/topics/root/linked for a fixture (orphan parent counts as root); header chips render the four numbers with labels in both modes | `lib/topics/__tests__/stats.test.ts`, `TopicsEditView.test.tsx`, `TopicsReadView.test.tsx` | actions |
| 3 | No `max-w-7xl` cap | Rendered workspace container tree contains no element with class `max-w-7xl` (query `container.querySelector(".max-w-7xl")` is null) in both modes | `TopicsWorkspace.test.tsx` | as #1 |
| 4 | Toggle semantics, flag, state kept, URL and storage | Group "Topics mode"; buttons named "Read-only" and "Edit" with `aria-pressed`; hidden when `viewPage` false; switching keeps search text, subject filter, selected topic; `router.replace` called with merged params; localStorage written (existing assertions, new labels) | `TopicsWorkspace.test.tsx` | `featureFlags` getter mock, `window.localStorage` |
| 5 | Search label, filter, clear, Cmd/Ctrl+K | Input found by `getByLabelText("Search topics")`; typing filters by title and description; clear button empties it; `keydown` with `{key:"k", metaKey:true}` and `{ctrlKey:true}` focuses the input and calls `preventDefault`; plain "k" does not | `TopicsHeader.test.tsx`, `TopicsReadView.test.tsx` | none |
| 6 | Share and New topic only in Edit | Edit: "Share 1 Topic"/"Share 3 Topics" button appears after ticking checkboxes and opens modal with ids; hidden at 0 selected; "New topic" present. Read: neither, no checkboxes, only per-topic "Edit" | `TopicsEditView.test.tsx`, `TopicsReadView.test.tsx` | share modal mock (existing) |
| 7 | Subject rail, counts per mode, New subject Edit-only | `countBySubject` direct vs inherited and Unassigned in both modes (unit); rail buttons have `aria-pressed`; click filters; Edit shows "Add Subject", Read does not | `lib/topics/__tests__/tree.test.ts`, `app/topics/components/__tests__/SubjectRail.test.tsx`, view tests | actions |
| 8 | Subject CRUD and panel | Create, update, delete subject flows show the same success messages; delete confirms; selecting a subject shows "Topics in this Subject" and Edit/Delete | `TopicsEditView.test.tsx` | `window.confirm` mock |
| 9 | Breakpoint column layout | See Notes (visual only). Unit-testable part: container has the responsive grid classes `xl:grid-cols-[...]` and no fixed-width wrapper | `TopicsEditView.test.tsx` (class presence only) | none |
| 10 | Tree semantics, keyboard, select all, checkbox labels | `getByRole("tree")`, `treeitem` count equals visible rows, `aria-expanded` toggles on click and ArrowRight/ArrowLeft, ArrowDown moves focus, Enter selects; checkbox found by label "Select Root A"; clicking checkbox does not select row; Select all / Deselect all toggles all filtered ids | `app/topics/components/__tests__/TopicTree.test.tsx`, `TopicsEditView.test.tsx` | none |
| 11 | Inline editor create/update, messages | New topic opens editor (no `dialog` role) with labelled Title/Subject/Parent topic; create calls `createTopic` with the FormData fields and shows "Topic created successfully!"; update calls `updateTopic`; server error shown; `?action=new` (`initialAction`) opens create mode once | `TopicsEditView.test.tsx`, `app/topics/components/__tests__/EditorPane.test.tsx` | actions, RichTextEditor mock (textarea with `data-testid="rte"` as today) |
| 12 | Dirty indicator, Discard, confirm on switch | Typing shows "Unsaved changes" and enables Discard; Discard restores original title and hides indicator; selecting another topic while dirty calls `confirm`, cancel keeps the current one | `TopicsEditView.test.tsx`, `EditorPane.test.tsx` | `window.confirm` |
| 13 | Last updated and Details from real fields only | With `updatedAt` the footer shows "Last updated ..."; without it nothing; Details shows Created/Updated; no text "Shared with"; `formatTopicDate` returns null for undefined/invalid, formats Date and ISO string | `lib/__tests__` or `lib/topics/__tests__/text.test.ts`, `EditorPane.test.tsx`, `ContextColumn.test.tsx` | none |
| 14 | Context column: links, unlink, link search, sub-topics, delete | Linked list renders; button "Unlink Child B" calls `unlinkTopics`; typing in "Link another topic" lists only unlinked non-self topics; picking calls `linkTopics`; sub-topics listed; "Add sub-topic" opens create mode with parent prefilled (`parentTopicId` in FormData); "Delete topic" confirms then calls `deleteTopic` and shows "Topic deleted successfully!"; descendants excluded from parent options | `TopicsEditView.test.tsx`, `ContextColumn.test.tsx`, `lib/topics/__tests__/tree.test.ts` (`getDescendantIds`) | actions, confirm |
| 15 | Read toolbar: sort, grid/tree, count | `sortTopics` unit cases (title, updated desc, created desc, missing last, stable); Sort select changes card order; Grid/Tree buttons `aria-pressed`; "Showing X of Y topics" text; Tree view has Expand all / Collapse all changing node count | `lib/topics/__tests__/sort.test.ts`, `TopicsReadView.test.tsx` | actions |
| 16 | Cards, reading pane, chips, Edit | Cards are buttons containing breadcrumb, title (h3), excerpt without markup (`htmlToExcerpt` unit), "N links . M sub-topics"; click opens pane (region "Selected topic") with full HTML, "Linked Topics" chip buttons, Edit calls `onRequestEdit(id)`, Close and Escape clear selection; chip click selects target and scrolls (`scrollIntoView` mock called) | `lib/topics/__tests__/text.test.ts`, `TopicsReadView.test.tsx`, `ReadingPane.test.tsx` | `Element.prototype.scrollIntoView` mock, actions |
| 17 | Deep links and redirect unchanged | `topicId` selects in both modes; unknown id ignored with no error text; `action=new` opens Edit create form; redirect tests untouched and passing | `TopicsWorkspace.test.tsx`, `TopicsEditView.test.tsx`, `TopicsReadView.test.tsx`, `app/topics-view/__tests__/page.test.tsx` | actions, `next/navigation` redirect |
| 18 | Empty, loading, no-results states | "No topics yet", "No topics match your search." + "Clear search", loading placeholder (`topics-mode-loading`), edit-mode "Select a Topic" | `TopicsEditView.test.tsx`, `TopicsReadView.test.tsx`, `TopicsWorkspace.test.tsx` | actions |
| 19 | Dark variants everywhere | Not reliably unit-testable; see Notes. Add a lightweight guard test that scans the new component source files and fails if a `bg-white`, `text-gray-9xx`, or `border-gray-200` class appears without a `dark:` sibling on the same className string | `app/topics/__tests__/darkMode.guard.test.ts` | `fs` |
| 20 | Accessibility | `getByRole` queries succeed for toggle, rail, tree, cards, editor controls, Unlink and Close buttons by name; every `input`/`select` has an accessible name (`getByLabelText`); no `div` with `onClick` and no role (guard test greps component sources for `<div onClick`); `jest-axe` is **not** a dependency, so no axe run | component tests above, `darkMode.guard.test.ts` (shared) | none |
| 21 | tsc, test, build pass | Run in CI/reviewer | n/a | n/a |

## Selectors that will change in existing tests
Update these deliberately; behaviour assertions stay.

| Existing selector (file) | Becomes | Why |
| ------------------------ | ------- | --- |
| `getByText("Subjects").parentElement` / `getByText("Total Topics")`, `"Root Topics"`, `"With Links"` (Edit and Read tests) | chip lookups, e.g. `within(getByRole("list", { name: "Topic statistics" }))` and `getByText(/^\d+ subjects?$/)` etc. | hero stat blocks replaced by chips |
| `findByText("New Topic")` / `getByText("New Topic")` | `getByRole("button", { name: "New topic" })` | header button, new casing |
| `getByPlaceholderText("Search topics...")` | `getByLabelText("Search topics")` | labelled search, new placeholder |
| `getByText("Loading...")` absence check | unchanged unless the loading text moves; keep the text "Loading..." in the new loading state | |
| `getByRole("button", { name: /Add Subject/ })` | unchanged (kept as accessible name) | |
| `getByRole("button", { name: /Math/ })`, `/Unassigned/`, `/^All/` | `/^All/` still matches "All topics 3"; others unchanged. Check counts with `toHaveTextContent` as today | rail buttons keep name + count text |
| `getByPlaceholderText("Enter topic title")` | `getByLabelText("Title")` | inline editor, labelled input |
| `getByRole("heading", { name: "Create New Topic" })`, `"Edit Topic"` text, buttons "Create Topic" / "Update Topic" | heading "New topic"; save buttons "Create topic" / "Save changes" | modal replaced by inline editor |
| `getByRole("heading", { name: "Root A", level: 2 })` after selecting | editor title is an input: `getByLabelText("Title")` has value "Root A"; breadcrumb and context headings are level 2 with other names | title is editable, not a heading |
| `findByTitle("Unlink")` | `getByRole("button", { name: "Unlink Child B" })` (the `title` attribute is kept as well) | |
| `getByRole("button", { name: "Share 1 Topic" })` / `"Share 3 Topics"` | unchanged (aria-label retained) | |
| `getAllByRole("checkbox")` index-based selection | unchanged or `getByRole("checkbox", { name: "Select Root A" })` | |
| `getByRole("heading", { name: "Root A", level: 3 })` in Read | card titles stay h3, but `closest("div.group")` lookups break; use `getByRole("button", { name: /Root A/ })` for cards | cards are buttons now |
| `getByText("Showing 1 of 3 topics")` | unchanged text | |
| `getByText("Expand All")` / `"Collapse All"` | `getByRole("button", { name: /Expand all/i })` | casing, Tree layout only |
| `getAllByText("Child B")).toHaveLength(2)` (card + tree node) | recompute: Grid layout shows the card only; Tree layout shows the tree only | tree no longer rendered beside cards |
| `getByText("Linked Topics")` absent until a card is expanded | present only inside the reading pane after selecting a card | expandable cards replaced by the pane |
| Read tests that expect inherited badge via `within(card).getByText("Math")` | same assertion on the card (subject name kept in card) | |
| `getByRole("group", { name: "Topics mode" })` | unchanged | |
| `getByRole("button", { name: "Edit" })` in Read | the Edit button now lives in the reading pane (after a card is selected) and there is no other button named exactly "Edit" in Read | |
| `getByRole("button", { name: "Read-only" })` | unchanged (sr-only suffix keeps the name) | |
| `app/topics-view/__tests__/page.test.tsx` | no change | redirect untouched |

## Notes
Cannot be unit-tested in jsdom; recorded as explicit gaps for the reviewer (verify manually or by code reading):
- Actual column layout, 64px header height, full-width rendering, sticky positions and independent column scrolling (jsdom has no layout; only class presence is asserted in #3 and #9).
- Bottom-sheet positioning and scrolling on phone, horizontal scrolling of the subject chip row, and 44px touch-target sizes (reviewer checks the `min-h-11 min-w-11` classes in code and ideally a browser check at 390px).
- Visual dark-mode correctness (only the class-pair guard in #19 is automated) and colour contrast.
- Focus ring visibility and the `Cmd` glyph rendering per platform.
- Real RichTextEditor behaviour inside EditorPane (it is mocked, as in the existing tests).

Test infrastructure: keep the existing mock set (`@/app/actions`, `next/navigation`, `next-auth/react`, Navigation, RichTextEditor, ShareTopicsModal, `@/lib/featureFlags`). Never touch real Mongo or network. Component tests render components directly with props and do not need the action mocks.

## Developer notes (implementation record)
Recorded gaps and deliberate deviations found while writing the tests:
- **Gap, #1/#18 loading placeholder (`topics-mode-loading`)**: the mode is resolved in an effect that RTL flushes inside `render`, so the placeholder cannot be observed; the test asserts it is gone once resolved. Edit ("Loading...") and Read ("Loading your knowledge base...") loading states are tested directly.
- **Gap, #9/#3 layout**: only class presence is asserted (`xl:grid-cols-[300px_minmax(0,1fr)_320px]`, `lg:grid-cols-...`, no `.max-w-7xl`); the Notes list above still applies. The 320/390/768/1024/1440 px manual check has not been done by the developer and the task stays unticked.
- **Toggle name**: "Read-only" is provided with `aria-label` on a button whose visible text is "Read" (the visible text is a prefix of the name). A visually hidden "-only" span made jsdom/dom-accessibility-api compute "Read -only".
- **Card/rail name clash**: a card's accessible name contains its subject badge text, so `getByRole("button", { name: /Math/ })` matches both the rail and cards in Read mode. Read and Workspace tests scope rail lookups with `within(getByRole("navigation", { name: "Subjects" }))`. Edit mode has no cards, so its rail lookups are unchanged.
- **Select all** now acts on the filtered topics in both directions (the old button compared against the filtered count but selected all topics). Identical when no filter is active.
- **Parent selector** now excludes the topic and all its descendants (the old one hid only the topic itself, so its children reappeared as roots), matching the acceptance criterion.
- **Create mode footer** shows "Cancel" (always enabled) instead of "Discard"; Edit mode shows "Discard" (disabled unless dirty). Existing workspace test used "Cancel".
- **Scroll target**: deep link and chip scrolling use `element.scrollIntoView` on `[data-topic-id]` instead of `window.scrollTo` (tests mock `Element.prototype.scrollIntoView`).
- **Dirty tracking** treats `<p></p>` as empty; other Tiptap HTML normalisation on load could still mark a legacy topic dirty. Not unit-testable with the mocked editor.
- Guard test `app/topics/__tests__/darkMode.guard.test.ts` checks each string literal that holds `bg-white`, `bg-gray-50/100`, `text-gray-6xx-9xx`, `border-gray-100/200/300` also holds a `dark:` utility, and that no clickable `div` lacks a role.
