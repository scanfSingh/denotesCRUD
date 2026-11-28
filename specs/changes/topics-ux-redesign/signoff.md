# Signoff: topics-ux-redesign

Generated: 2026-11-28T11:00:09Z
Branch: feature/topics-ux-redesign (uncommitted working tree vs main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | OK (2 recorded exceptions) | "Run tsc/test/build" is covered by gates 5-6 below. The manual 320/390/768/1024/1440 px light and dark browser check is unticked: recorded gap for the user to check by eye. No concrete layout or dark-mode defect found in code. |
| 2 Spec conformance | OK | Files match design.md Impacted Files. Containers are thin (Edit 599 lines, Read 232). Server actions, mode.ts, RichTextEditor, ShareTopicsModal and page.tsx are unchanged. Workspace diff only removes the strip and passes modeToggle. Layout classes match the breakpoint table. Mockup elements are mapped as the design says; Shared with, unread sorts and the mobile menu button are omitted as specified. |
| 3 Acceptance criteria | OK | See below. Existing tests were rewritten only for the selectors listed in test.md. No .skip/xit/todo found; behaviour assertions retained (create/update/delete/link/unlink/subject CRUD/share/deep links/redirect). |
| 4 Safety and hygiene | OK | No new actions or routes, no env vars, no secrets. No console.log or TODO. The single console.error in the Read load catch was already in the old view. |
| 5 Jest | OK | 58 suites, 446 tests passed. |
| 6 tsc and build | OK | tsc --noEmit exit 0 with no output. npm run build exit 0. |

## Acceptance Criteria
- [x] No hero or strip, one ~64px header with h1, chips, search, toggle: `app/topics/components/TopicsHeader.tsx:70-76` (sticky top-16, md:min-h-16); strip removed in `app/topics/TopicsWorkspace.tsx`.
- [x] Stat chips same four values: `lib/topics/stats.ts:12-18`, `TopicsHeader.tsx:55-60`. See the orphan-root note under Known issues.
- [x] No max-w-7xl, full width: `app/topics/TopicsEditView.tsx:440`, `app/topics/TopicsReadView.tsx:150`. Guard and workspace tests assert it.
- [x] Toggle group "Topics mode", aria-pressed, hidden when the flag is off, state preserved, router.replace and localStorage unchanged: `app/topics/TopicsModeToggle.tsx:21-43`, `TopicsWorkspace.tsx:74-76`.
- [x] Labelled search, filter, clear, Cmd/Ctrl+K: `TopicsHeader.tsx:34-44,77-114`; `lib/topics/tree.ts:107-121`.
- [x] Share and New topic in Edit only, name "Share N Topic(s)": `TopicsEditView.tsx:391-410`. Read passes no actions and has no checkboxes. The only Edit button is in the pane (`app/topics/components/ReadingPane.tsx:88`).
- [x] Subject rail, direct counts in Edit and inherited in Read, Add Subject Edit-only: `app/topics/components/SubjectRail.tsx`, `TopicsEditView.tsx:382`, `TopicsReadView.tsx:132`, `lib/topics/tree.ts:131-145`.
- [x] Subject CRUD and panel with the same messages and confirms: `TopicsEditView.tsx:205-271,520-528`.
- [x] Breakpoint columns: `TopicsEditView.tsx:440` (xl 3 col, lg 2 col, stacked below).
- [x] Tree semantics, keyboard, labelled checkboxes, Select all: `app/topics/components/TopicTree.tsx:80-110,134-150,181-193`; `TopicsEditView.tsx:360-365`.
- [x] Inline editor create/edit, labelled controls, unchanged messages: `app/topics/components/EditorPane.tsx`, `TopicsEditView.tsx:179-203`; `?action=new` at `:113-116`.
- [x] Unsaved indicator, Discard, confirm on switch: `TopicsEditView.tsx:93-99,149,273-278,333-340`, `EditorPane.tsx:84-88`.
- [x] Last updated and Details only from real fields, no "Shared with": `EditorPane.tsx:60`, `app/topics/components/ContextColumn.tsx:170-176`.
- [x] Context column: unlink aria-label, link search excludes self and linked, sub-topics, Add sub-topic with parent prefilled, Delete with the same confirm: `ContextColumn.tsx`, `TopicsEditView.tsx:248-260,324-331`.
- [x] Read toolbar with sort, grid/tree, "Showing X of Y topics", expand/collapse: `app/topics/components/ReadToolbar.tsx`.
- [x] Cards are buttons; the reading pane has Edit, Close, chips, bottom sheet below xl: `app/topics/components/TopicCard.tsx`, `ReadingPane.tsx:62-66`; chip click selects and scrolls at `TopicsReadView.tsx:99-113`.
- [x] Deep links: `TopicsEditView.tsx:101-120`, `TopicsReadView.tsx:66-72`. The /topics-view redirect is untouched and its test passes.
- [x] Empty, loading and no-results states with Clear search: `TopicsReadView.tsx:159-194`, `TopicsEditView.tsx:487-498,544-553`.
- [x] Dark pairs: `app/topics/__tests__/darkMode.guard.test.ts` passes for every component. Reviewer spot-read of all components found no unpaired light class.
- [x] Accessibility: native controls, FOCUS_RING, aria-labels, min-h-11 below md throughout.
- [x] tsc, tests, build pass.

## Developer deviations (judged)
- Read-only name via aria-label: acceptable. The visible text "Read" is a prefix of the name, so label-in-name holds.
- Select all acts on filtered topics: acceptable. It fixes an old inconsistency and is identical when no filter is active.
- Parent selector excludes descendants: acceptable. The AC requires it and it prevents cycles.
- Create-mode footer shows Cancel: acceptable. Discard has nothing to restore in create mode, and Cancel confirms when dirty.
- scrollIntoView instead of window.scrollTo: acceptable. The columns scroll independently at xl, so window.scrollTo would not work.
- "Create a topic" empty-state label: acceptable. It avoids a duplicate "New topic" accessible name.
- Sort disabled in tree layout: acceptable. The tree is always title-ordered, so this avoids a dead control.

## Dirty tracking with Tiptap HTML normalisation
Opening an existing topic does not falsely show "Unsaved changes". With @tiptap/core 3.13, setContent emits an update by default, but the editor only emits it when the document actually changes (`!prevState.doc.eq(state.doc)`, core index.js:4941). RichTextEditor's mount-time sync (`content !== editor.getHTML()` then setContent) re-parses the same content into an equal document, so it emits nothing and onChange never fires on open. The editor is remounted via key=formKey. `<p></p>` is also normalised to empty. Only a user edit changes formData.

## Known issues
- Manual browser check at 320/390/768/1024/1440 px, light and dark, not done (nobody has a browser). Check by eye: no horizontal scroll at 320, the sticky header under Navigation, independent column scroll at xl, the bottom sheet, the horizontal subject chip row, 44px targets.
- The Root chip counts a topic whose parent no longer exists as root; the old hero used only `!parentTopicId`. This differs only for orphaned data, and design.md and test.md specify it deliberately.
- Escape closes the Read reading pane from anywhere, including the search input. This is minor.
- If a user edits a legacy non-canonical description and then manually reverts it, the indicator stays on (normalised HTML differs from the stored string). This is cosmetic.
- Header stat chips are hidden below md, as documented in the design.
