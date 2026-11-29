# Test Plan: shared-topics-in-topics

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | No "Shared" nav link | Navigation renders no link with name "Shared" and no href `/shared-topics`, with all nav flags on | app/components/__tests__/Navigation.test.tsx (add if absent) | next/navigation, next-auth/react, featureFlags |
| 2 | `/shared-topics` redirects | page calls `redirect("/topics?mode=view&shared=1")`; with `topicId=<24hex>` appends it; invalid topicId is dropped | app/shared-topics/__tests__/page.test.tsx | next/navigation `redirect` |
| 3 | Inbound links updated | SharedWithYou "View all" and cards, StatTiles tile link to `/topics?mode=view&shared=1...` (card includes `topicId`); guest page has no shared link; email HTML contains `/topics?mode=view&shared=1`; sitemap has no `/shared-topics` | app/components/home/__tests__/SharedWithYou.test.tsx, StatTiles.test.tsx, app/__tests__/home-page.test.tsx, lib/__tests__/email.test.ts, app/__tests__/sitemap.test.ts | nodemailer, next/link |
| 4 | "Shared with me (n)" option | TopicNavigator shows the option with count when `sharedCount` given, none otherwise; Workspace hides it when `social.sharedTopics` false | app/topics/components/__tests__/TopicNavigator.test.tsx, app/topics/__tests__/TopicsWorkspace.test.tsx | featureFlags |
| 5 | Own counts/stats exclude shared | With 2 own and 3 shared topics, "All topics (2)" and stat line "2 topics"; shared count only in its option | app/topics/__tests__/TopicsReadView.test.tsx, TopicsEditView.test.tsx | `@/app/actions` (getTopics, getSubjects, getSharedTopics, getSharedTopicsByMe), ShareTopicsModal |
| 6 | Grouped list with sharer and date | flattenShared dedupes and orders; groupBySharer groups; SharedTopicList renders a heading per sharer and rows showing name and date | lib/topics/__tests__/shared.test.ts, app/topics/components/__tests__/SharedTopicList.test.tsx | none |
| 7 | Reader notice, announced | SharedTopicReader renders `role="status"` containing "Shared by Ann" and "read-only" | app/topics/components/__tests__/SharedTopicReader.test.tsx | none |
| 8 | Read mode: no Edit button | in ReadView with shared filter and selected shared topic, `queryByRole("button",{name:/edit/i})` is null | app/topics/__tests__/TopicsReadView.test.tsx | actions |
| 9 | Edit mode read-only | in EditView with shared topic selected: no textbox/title field, no Save, Delete, Add sub-topic, Share buttons, no checkboxes | app/topics/__tests__/TopicsEditView.test.tsx | actions, tiptap/EditorPane mock if present |
| 10 | Mode toggle keeps read-only | Workspace: shared topicId selected, toggle to Edit, still shows shared notice and no editor; URL keeps `shared=1` and topicId | app/topics/__tests__/TopicsWorkspace.test.tsx | next/navigation, actions |
| 11 | No selection / share set | shared rows have no checkbox; "Select all" absent in shared filter; ShareTopicsModal mock never receives a shared id | app/topics/__tests__/TopicsEditView.test.tsx | ShareTopicsModal mock |
| 12 | Deep link resolution | topicId of own topic -> own; of shared topic -> shared reader; unknown id (not in either) -> nothing selected; `getTopic` never called with shared id as a source of content | app/topics/__tests__/TopicsReadView.test.tsx, TopicsEditView.test.tsx | actions |
| 13 | Shared failure isolated | `getSharedTopics` rejects: own topics still render; Shared source shows `role="alert"` with Retry; Retry calls the action again | app/topics/__tests__/TopicsReadView.test.tsx | actions |
| 14 | Empty state | zero shares -> message and link to `/friends` | app/topics/components/__tests__/SharedState.test.tsx | none |
| 15 | Loading state | pending `getSharedTopics` shows "Loading shared topics" while own topics are rendered | app/topics/__tests__/TopicsReadView.test.tsx | actions (pending promise) |
| 16 | Dark pairs | existing guard passes with new components | app/topics/__tests__/darkMode.guard.test.ts | none |
| 17 | Info drawer shared-with indicator | InfoDrawer with `sharedWith=["Bob","Cy"]` shows "Shared with Bob, Cy"; absent otherwise; EditView hides it when `getSharedTopicsByMe` rejects | app/topics/components/__tests__/InfoDrawer.test.tsx, app/topics/__tests__/TopicsEditView.test.tsx | actions |
| 18 | Flags | `featureFlags.navigation` has no `sharedTopics`; type-check passes (`npx tsc --noEmit`) | lib/__tests__/featureFlags.test.ts (if present) | none |
| 19 | `buildTopicsHref` | emits `mode=view&shared=1&topicId=x` in stable order | lib/topics/__tests__/mode.test.ts | none |

## Notes
- Criterion 3 "no source file links to /shared-topics" is also checked by the final `grep` in tasks.md; the reviewer should run it.
- Criterion 16 (colour/mono-safety beyond `dark:` pairs) and the visual look of the notice are not unit-testable; recorded as explicit gaps (the notice text plus `role="status"` is asserted instead).
- Server-side authorisation for shared reads is unchanged and covered by existing `getSharedTopics` behaviour; no new server code takes a shared topic id, so no new server test is added.
- Existing tests that assert `/shared-topics` hrefs or the select's option list must be updated, not deleted.
