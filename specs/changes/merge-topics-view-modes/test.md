# Test Plan: merge-topics-view-modes

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Toggle with Read-only / Edit and `aria-pressed` | Two buttons render; the active one has `aria-pressed="true"`, the other `"false"` | `app/topics/__tests__/TopicsWorkspace.test.tsx` | `next/navigation`, `next-auth/react`, `@/app/actions`, Navigation, RichTextEditor, ShareTopicsModal stubs |
| 2 | Default is Edit | No `mode` param, empty localStorage: Edit is pressed and the "New Topic" button exists | `app/topics/__tests__/TopicsWorkspace.test.tsx`; `lib/topics/__tests__/mode.test.ts` (`resolveMode`) | same, `useSearchParams` |
| 3 | `mode=edit` / `mode=view` / invalid | `mode=edit` shows "New Topic"; `mode=view` shows no edit controls; `mode=bogus` falls back to stored, then to edit | `lib/topics/__tests__/mode.test.ts` (`parseMode`, `resolveMode`); `TopicsWorkspace.test.tsx` | same |
| 4 | URL beats stored preference | stored `edit` + URL `view` resolves to `view`; the reverse too | `lib/topics/__tests__/mode.test.ts` | none |
| 5 | Toggle updates URL (replace), keeps params, persists | Clicking Edit calls `router.replace` (not `push`) with `mode=edit` and the other params preserved, and writes localStorage `denotes.topics.mode`; stored pref is used when URL has no mode; a throwing `localStorage` does not crash | `app/topics/__tests__/TopicsWorkspace.test.tsx`; `lib/topics/__tests__/mode.test.ts` (`buildTopicsHref`) | `next/navigation` (`replace` spy), `Storage.prototype` spy |
| 6 | Search, subject tab and selected topic survive a toggle | Type a search, toggle mode, search input still holds the text | `app/topics/__tests__/TopicsWorkspace.test.tsx` | same, `getTopics`/`getSubjects` fixtures |
| 7 | No view mounts before mode resolves | `getTopics` is called once, not twice, after the initial render with a stored `view` preference | `app/topics/__tests__/TopicsWorkspace.test.tsx` | same |
| 8 | Read-only has no mutation controls | In `mode=view` with topics loaded there is no button/checkbox/dialog for New Topic, Add Subject, Edit, Delete, Link, Unlink, Share, and none of `createTopic`/`updateTopic`/`deleteTopic`/`linkTopics`/`createSubject` is called | `app/topics/__tests__/TopicsReadView.test.tsx` | `@/app/actions` mocks |
| 9 | Read-only keeps `/topics-view` capabilities | Stats numbers, search filters and clear, subject tab filters (inherited subject), Unassigned tab, grid/list toggle, Expand/Collapse All, card expand shows linked chips and clicking a chip highlights the target, breadcrumb, "No topics match" empty state, results count | `app/topics/__tests__/TopicsReadView.test.tsx` | `@/app/actions` mocks, `window.scrollTo` stub |
| 10 | Edit keeps `/topics` capabilities | New Topic opens the form and submit calls `createTopic`; selecting a topic then Edit calls `updateTopic`; Delete (with `confirm` mocked) calls `deleteTopic`; Link select calls `linkTopics`, Unlink calls `unlinkTopics`; Add Subject calls `createSubject`; subject edit/delete; checkbox + "Share 1 Topic" opens the modal with the selected ids; error text shown on `{success:false}` | `app/topics/__tests__/TopicsEditView.test.tsx` | `@/app/actions` mocks, `RichTextEditor`/`ShareTopicsModal` stubs, `window.confirm` |
| 11 | "Edit" action on a Read-only card | Clicking it requests Edit mode with that topic id (`router.replace` to `mode=edit&topicId=...`) | `app/topics/__tests__/TopicsWorkspace.test.tsx` | same |
| 12 | `topicId` deep link | Read-only: the topic's card is expanded/selected and `scrollTo` called; Edit: `getTopic(id)` is called and the detail panel shows its title; `getTopic` returning null shows nothing and no error banner | `TopicsReadView.test.tsx`; `TopicsEditView.test.tsx` | `@/app/actions` mocks |
| 13 | `action=new` | `?action=new` opens Edit mode with the "Create New Topic" form visible, only once | `app/topics/__tests__/TopicsWorkspace.test.tsx` | same |
| 14 | `/topics-view` redirect | `redirect` called with `/topics?mode=view`; with `topicId=abc` called with `/topics?mode=view&topicId=abc`; with `topics.viewPage` off called with `/topics` | `app/topics-view/__tests__/page.test.tsx` | `next/navigation` `redirect`, `@/lib/featureFlags` |
| 15 | Single nav entry | Nav renders one link named Topics with `href="/topics"` and no link named View or `/topics-view` | `app/components/__tests__/Navigation.test.tsx` | existing mocks |
| 15b | Home "View" tile removed | Home page has no link to `/topics-view` | `app/__tests__/home-page.test.tsx` | existing mocks |
| 16 | Three "Open topic" links | hrefs equal `/topics?mode=view&topicId=t1` | `app/mock-interview/__tests__/ProgressPanel.test.tsx`; `LearningPlanPanel.test.tsx`; `app/components/__tests__/InterviewProgressWidget.test.tsx` (update existing assertions) | existing mocks |
| 17 | `viewPage` off means Edit-only | With the flag off: no toggle rendered, `mode=view` renders Edit mode | `app/topics/__tests__/TopicsWorkspace.test.tsx`; `lib/topics/__tests__/mode.test.ts` (`resolveMode` with `viewEnabled:false`) | `@/lib/featureFlags` mock or `jest.isolateModules` with env |
| 18 | Flag cleanup | `featureFlags.navigation` has no `topicsView`; `topics.viewPage` still exists; `listToggleableFlags()` has `topics.viewPage` and not `navigation.topicsView` | `lib/__tests__/featureFlags.test.ts` | none |
| 19 | Sitemap and docs | `sitemap()` has no `/topics-view` URL; `FEATURE_FLAGS.md` has no `NEXT_PUBLIC_FF_NAV_TOPICS_VIEW` row; SKILL.md layout line mentions topics modes (read-the-file test in the style of `app/__tests__/progress-docs.test.ts`) | `app/__tests__/topics-docs.test.ts` | `fs` (real) |
| 20 | tsc, tests, build pass | Run by the reviewer | n/a | n/a |

## Notes
- Criterion 20 and the visual aspects (sticky toggle bar placement, identical look to the old pages, no flash of the wrong mode in a real browser, scroll animation) cannot be unit-tested in jsdom; the reviewer records them as explicit gaps and verifies by reading code or running the app. Criterion 7 is tested only via fetch counts.
- Component tests follow repo conventions: Testing Library with `getByRole` first, then `getByTestId`, then `getByText`. Mock `@/app/actions`, `next-auth/react`, `next/navigation`, `Navigation`, `RichTextEditor` (Tiptap) and `ShareTopicsModal`. Never hit Mongo or real services.
- If `lib/topics/tree.ts` is extracted, add `lib/topics/__tests__/tree.test.ts` covering `buildTree` (nesting, alphabetical sort, orphan parent becomes root) and `getTopicSubject` (direct and inherited).
- No new server code means no new `logError` assertions are needed; if a server error path is added, add a test that `logError` is called (see `app/__tests__/actions.error-logging.test.ts`).

## Developer notes (gaps and deviations)
- `lib/topics/tree.ts` was not extracted (optional task), so no `tree.test.ts` exists.
- Criterion 7 (no flash of the wrong mode) is covered by a fetch-count test (one `getTopics` call with a stored `view` preference) and a loading placeholder (`topics-mode-loading`) shown until the mode resolves; the real-browser flash is not testable in jsdom.
- Criterion 8: the Read-only "Edit" button on an expanded card is intentional (criterion 11) and only requests a mode switch; the test asserts no other mutation controls exist and no mutation action is called.
- Criteria 15/15b are covered in `Navigation.test.tsx` and `home-page.test.tsx`; 14 in `app/topics-view/__tests__/page.test.tsx`; 17 also in `TopicsWorkspace.test.tsx` and `mode.test.ts`; 18 in `lib/__tests__/featureFlags.test.ts`; 19 in `app/__tests__/topics-docs.test.ts`.
- Criterion 20 (full `npm test`, `npm run build`) is left to the reviewer.
