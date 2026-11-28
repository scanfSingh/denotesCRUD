# Tasks: topics-ux-redesign

## Implementation Checklist

### Pure logic (lib/topics)
- [x] Add `lib/topics/tree.ts`: `TopicNode` type, `buildTree` (title-sorted, as today), `getTopicSubject` (inherited), `getBreadcrumb`, `getDescendantIds`, `filterTopics` (search + subject filter, inherited in Read / direct in Edit via option), `countBySubject(topics, subjects, "direct" | "inherited")` (plus Unassigned). Copy semantics exactly from the two views.
- [x] Add `lib/topics/stats.ts`: `computeTopicStats(topics, subjects)` returning `{ subjects, topics, root, linked }`.
- [x] Add `lib/topics/sort.ts`: `SortKey`, `sortTopics(topics, key)` (title A-Z default; updated/created descending; missing timestamps last; stable).
- [x] Add `lib/topics/text.ts`: `htmlToExcerpt(html, max)` (strip tags/entities, collapse whitespace, truncate with ellipsis).
- [x] Add a small date formatter helper in `lib/topics/text.ts` (`formatTopicDate(value)` returning `null` for missing/invalid).

### Presentational components (app/topics/components)
- [x] `TopicsHeader.tsx`: h1, stat chips list, labelled search with clear button and Cmd/Ctrl+K focus shortcut, `modeToggle` and `actions` slots, compact 64px, wraps below `md`.
- [x] Restyle `TopicsModeToggle.tsx` for the header ("Read"/"Edit", sr-only "-only", group label "Topics mode", `aria-pressed`, 44px below `md`, remove hint text).
- [x] `SubjectRail.tsx`: vertical rail at `lg+`, scrolling chip row below; All, subjects, Unassigned, counts, `aria-pressed`, optional Add Subject button.
- [x] `TopicTree.tsx`: tree roles, roving tabindex and arrow keys, optional checkboxes with labels, link indicator, child counts, highlight support.
- [x] Move `ParentTopicSelector` to `ParentTopicSelector.tsx`; restyle only.
- [x] `EditorPane.tsx`: breadcrumb, title input, Subject select, Parent selector, `RichTextEditor`, "Unsaved changes", sticky footer (Last updated, Discard, Save/Create). Create and edit modes.
- [x] `ContextColumn.tsx`: Linked topics with Unlink buttons, `LinkTopicSearch` (combobox + listbox), Sub-topics with Add sub-topic, Details (Created, Updated) with Delete topic.
- [x] `SubjectPanel.tsx`: move the existing subject detail panel.
- [x] `SubjectFormModal.tsx`: move the existing subject modal (dialog semantics, labelled inputs, colour picker as buttons with `aria-label`/`aria-pressed`).
- [x] `TopicCard.tsx` and `CardGrid.tsx` (one real button per card, excerpt, counts, `aria-pressed`).
- [x] `ReadToolbar.tsx` (count heading, Sort select, Grid/Tree toggle, Expand/Collapse all).
- [x] `ReadingPane.tsx` (right pane at xl, bottom sheet below; Edit, Close, linked chips; Escape closes; focus management).

### Containers
- [x] Rewrite `TopicsEditView.tsx` as a container using the components above: keep state, `init` deep-link effect, `initialAction`, selected-id sync, all handlers and messages; add dirty tracking, Discard, confirm-on-switch, Add sub-topic, link search wiring; remove the topic form modal and the hero/tabs/max-w wrapper.
- [x] Rewrite `TopicsReadView.tsx` as a container: keep load, deep link, `pendingScrollId`, highlight, filtering and inherited counts; add sort, Grid/Tree state, selection to reading pane, chip navigation, Edit.
- [x] Update `TopicsWorkspace.tsx`: delete the sticky strip, pass `modeToggle` to both views, keep all state and mode logic untouched.

### Layout and polish
- [x] Full-width grid per the breakpoint table (xl three columns with independent scroll, lg two, below stacked); header `sticky top-16 z-40`; verify it does not collide with `Navigation` (`sticky top-0 z-50`, 64px).
- [x] Dark-mode pass: confirm every light class has a `dark:` pair; no hex colours from the mockups.
- [x] Accessibility pass: labels, `aria-label` on icon buttons, `focus-visible` rings, 44px targets below `md`, tree keyboard behaviour, reading-pane focus handling.
- [ ] Manual check at 320, 390, 768, 1024, 1440 px in light and dark: no horizontal page scroll, columns behave per the breakpoint table.

### Tests and docs
- [x] Add new unit tests per `test.md` and update the existing tests for the selector changes listed there.
- [x] One-line note in `FEATURE_FLAGS.md` (no new flag) and optional SKILL.md layout line.
- [ ] Run `npx tsc --noEmit`, `npm test`, `npm run build`.

## Notes
- Order: lib helpers (with tests) first, then leaf components, then containers, then workspace. Do not rewrite containers until the helpers are in; the old views can keep compiling meanwhile.
- Move code verbatim first (tree/subject/parent helpers, subject modal, subject panel), commit-sized, then restyle; this keeps behaviour diffs reviewable.
- Do not touch server actions, `lib/topics/mode.ts`, `app/topics-view/page.tsx`, `RichTextEditor`, `ShareTopicsModal`.
- Counting semantics are the main regression risk: Edit rail counts are direct (`t.subjectId === id`), Read rail counts are inherited via `getTopicSubject`. `countBySubject` must take the mode explicitly and be tested for both.
- The RichTextEditor is mocked in tests; EditorPane must keep passing `value`/`onChange` the same way the old modal did (check its props before moving).
- Views remount on mode switch and refetch, as before. Keep the lifted-state contract (`searchQuery`, `activeSubjectFilter`, `selectedTopicId`) intact.
- Edit mode on phone is not in the mockups; implement the stacked layout from the breakpoint table and do not invent further design.
