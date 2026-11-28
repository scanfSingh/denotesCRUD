# Tasks: topics-workspace-v2

## Implementation Checklist

### Lib / data layer (pure, unit-tested first)
- [x] Add `lib/topics/navigation.ts` with `flattenTreeIds` and `getAdjacentIds`.
- [x] Add `lib/topics/meta.ts` with `buildTopicMeta`.
- [x] Add `lib/topics/prefs.ts` with `NAV_COLLAPSED_KEY`, `readNavCollapsed`, `writeNavCollapsed` (storage errors swallowed).
- [x] Add `app/topics/components/useIsDesktop.ts` (`matchMedia("(min-width: 1024px)")`, default `true`, change listener cleanup).

### Shared components
- [x] Add `StatLine.tsx` (one-line "N subjects · N topics · N root · N linked", same singular rules as the old chips).
- [x] Modify `TopicsHeader.tsx`: drop the `stats` prop and chips list, set 52px height at `md+`, keep search, Cmd/Ctrl+K, slots.
- [x] Add `TopicNavigator.tsx` (subject select with counts and Unassigned, dot, footer `StatLine`, `children` slot, `collapsible` flag, `aria-label` prop).
- [x] Add the Subject options menu inside `TopicNavigator.tsx` (or its own `SubjectOptionsMenu.tsx` if over about 250 lines): menu button, items, Escape/outside-click/arrow keys, focus return.
- [x] Add navigator collapse: collapsed 56px rail with "Expand navigator", "Collapse navigator" button, `aria-expanded`, focus moves to the counterpart button after toggle.

### Edit mode components
- [x] Move `LinkTopicSearch` from `ContextColumn.tsx` into `LinkTopicSearch.tsx`; add optional `autoFocus` and `onClose` (Escape) props; logic otherwise unchanged.
- [x] Add `LinkedChips.tsx`: chip open button, `Unlink <title>` button, "+ Link" disclosure (`aria-expanded`, `aria-controls`), focus to the search on open and back to "+ Link" on close or pick.
- [x] Add `InfoDrawer.tsx` from `ContextColumn` sections: Sub-topics with "Add sub-topic", Details (Created, Updated), "Delete topic", heading "Topic info" (`tabIndex={-1}`), Close button, `hidden` when closed, Escape closes.
- [x] Add a `compact` prop to `ParentTopicSelector.tsx` (styling only).
- [x] Rework `EditorPane.tsx`: top bar (breadcrumb, Unsaved changes, Info, Expand editor, Discard/Cancel, Save), title, meta row (Subject, Parent, `LinkedChips`), tall `RichTextEditor` wrapper, slim non-sticky footer "Last updated".
- [x] Wire Info focus management (focus heading on open, return to Info button on close) and the Expand editor toggle (`aria-pressed`, `lg+` only).

### Edit view container
- [x] Modify `TopicsEditView.tsx`: two-column grid with collapsed/hidden variants, remove right aside and `ContextColumn`, read/write `navCollapsed` via prefs after mount, add `navHidden` and `drawerOpen` state.
- [x] Change subject selection in `TopicsEditView.tsx`: filter only, no `confirmDiscard`, do not clear the open topic; show `SubjectPanel` only when a real subject is selected and nothing is open.
- [x] Wire the Subject options menu to the existing subject form, `handleEditSubject` and `handleDeleteSubject`.
- [x] Keep below-`lg` stacking with the existing Hide/Show tree disclosure; verify no horizontal scroll at 320px by class review.

### Read mode components
- [x] Add `TopicList.tsx` (item buttons, `aria-current`, `data-topic-id`, meta line, highlight ring).
- [x] Add `ListControls.tsx` (Sort by select, Layout group with List view / Tree view, Expand all / Collapse all, "Showing X of Y topics").
- [x] Add `TopicReader.tsx` desktop variant (region "Selected topic", breadcrumb, Previous/Next/Edit, article, dates line, linked chips, placeholder).
- [x] Add the non-desktop dialog variant to `TopicReader.tsx` (Back, bottom bar, focus move and trap, Escape, scroll lock, focus return handled by the view).

### Read view container
- [x] Modify `TopicsReadView.tsx`: compose `TopicNavigator` (non-collapsible, "Topic list"), `ListControls`, `TopicList`/`TopicTree`, `TopicReader`; compute ordered ids (sorted list, or `flattenTreeIds` in Tree view) and prev/next handlers with scroll-into-view.
- [x] Add the live region announcing the shown topic; keep deep link, highlight timer, `onRequestEdit`, empty, loading and no-results states.

### Cleanup
- [x] Delete `ContextColumn.tsx`, `CardGrid.tsx`, `TopicCard.tsx`, `ReadToolbar.tsx`, `SubjectRail.tsx`, `ReadingPane.tsx`; grep to confirm no imports remain.
- [x] Remove `htmlToExcerpt` from `lib/topics/text.ts` and its tests if grep shows no other user.

### Tests
- [x] Add unit tests for `navigation`, `meta`, `prefs`, `useIsDesktop`, `StatLine`.
- [x] Add/rewrite component tests: `TopicNavigator`, `LinkedChips`, `LinkTopicSearch`, `InfoDrawer`, `EditorPane`, `TopicList`, `ListControls`, `TopicReader`, `TopicsHeader`.
- [x] Update `TopicsEditView.test.tsx`, `TopicsReadView.test.tsx`, `TopicsWorkspace.test.tsx` for the selector changes in test.md; delete `ContextColumn`, `SubjectRail`, `ReadingPane` tests.
- [x] Confirm `darkMode.guard.test.ts` passes (it scans `components/` automatically; keep the view files in its list).

### Docs and verification
- [x] Update one line in `.claude/skills/denotes-project/SKILL.md` (new `lib/topics/` helpers).
- [ ] Run `npx tsc --noEmit`, `npm test`, `npm run build`.
- [ ] Manual browser check at 320, 390, 768, 1024, 1440 px, light and dark (collapse, expand editor, drawer, reader, 44px targets). If no browser is available, record it as a gap for the reviewer, as in `topics-ux-redesign`.

## Notes
- Order matters: lib helpers and `useIsDesktop` first, then shared components, then the Edit and Read components, then containers, then deletion (delete only after the containers stop importing the old files, so `tsc` stays green at each step).
- Containers keep every server-action call and message. Do not move handlers into components.
- Never render the same control in two places and hide one with CSS; use `useIsDesktop` so tests and screen readers see one copy.
- `RichTextEditor.tsx` must not be edited. Height comes from the wrapper's `[&_.ProseMirror]:min-h-[55dvh]` descendant selector (it must beat the editor's own `min-h-[150px]`; verify in the built CSS).
- Tailwind typography sets font size on `.prose`; use `text-[17px]!` and `leading-[1.8]!` (v4 trailing-bang important) on the reader prose container and confirm.
- Header offsets: Navigation 64px plus header 52px, so columns use `calc(100dvh-7.25rem)`. The header is `sticky top-16`.
- The reader dialog must use a z-index above `Navigation` (`z-50`): `z-[60]`.
- Keep accessible names that tests rely on: "Read-only", "Edit", "Title", "Parent topic", "Search topics", "Select <title>", "Unlink <title>", "Delete topic", "Add sub-topic", "Share N Topic(s)", "Add Subject", "Save changes", "Create topic", "Discard", "Sort by", "Layout", region "Selected topic".
