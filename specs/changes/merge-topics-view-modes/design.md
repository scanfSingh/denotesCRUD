# Design: merge-topics-view-modes

## Approach
Keep the two big client components largely intact and put a thin workspace on top rather than rewriting ~1800 lines. `app/topics/page.tsx` becomes a small server component that renders `<TopicsWorkspace />` inside `<Suspense>` (needed for `useSearchParams`). `TopicsWorkspace` (client) renders `ProtectedRoute` + `Navigation` once, resolves the mode, renders a sticky mode-toggle bar, and mounts exactly one of `TopicsEditView` (the current `/topics` page body) or `TopicsReadView` (the current `/topics-view` page body). Both views drop their own `ProtectedRoute`/`Navigation` wrappers and keep their own data loading and look. Shared state that must survive a toggle (`searchQuery`, `activeSubjectFilter`, `selectedTopicId`) is lifted into the workspace and passed to the views as controlled props. Views load their own data, so a toggle remounts and refetches; this is acceptable and keeps edits fresh.

Pure logic goes in `lib/topics/mode.ts` (no I/O, easy to unit test): `parseMode`, `resolveMode`, `buildTopicsHref`, storage key constant. The tree/subject helpers duplicated in both views (`buildTree`, `getTopicSubject`, breadcrumb) may be extracted to `lib/topics/tree.ts` and reused by both. This is optional and only done if it is a pure move with no behaviour change. If done, test it.

Mode resolution: valid URL `mode` (`view` | `edit`) wins; else `localStorage["denotes.topics.mode"]` if valid; else `"edit"` (the default, chosen by the user; `resolveMode` falls back to `"edit"`). The localStorage read happens in an effect (SSR-safe), and the workspace renders a loading placeholder until resolved, so no view mounts twice. `action=new` forces `edit` and opens the create form once. The toggle calls `router.replace(pathname + "?" + params, { scroll: false })` after setting `mode`, preserving other params, and writes localStorage in a try/catch (storage may be unavailable). When `topics.viewPage` is false, the mode is forced to `edit` and the toggle is hidden.

Deep link: `topicId` (query param) is applied after the view loads its data. Read-only: select the card and `scrollToTopic`. Edit: call the existing `getTopic(id)` and select it. If it is not found (null), do nothing. `getTopic` is user-scoped, so another user's id leaks nothing. The Read-only card gets an "Edit" button that calls the workspace `onRequestEdit(topicId)`, which switches to `mode=edit&topicId=<id>`.

Redirect: `app/topics-view/page.tsx` is replaced by a server component that calls `redirect()` from `next/navigation`, building `/topics?mode=view` (+ `topicId` if present; or `/topics` when `topics.viewPage` is off). A server component is chosen over `next.config.js` `redirects()` so the query string is forwarded explicitly and the behaviour is unit-testable. `app/topics-view/layout.tsx` is deleted. A temporary (307) redirect is used so it can be changed later.

Shared topics: unchanged page and nav entry. Read-only for shared topics is already the case there, and the merged page only shows own topics, so no change is needed.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/topics/mode.ts` | add | `TopicsMode`, `parseMode`, `resolveMode({urlMode, stored, viewEnabled})`, `buildTopicsHref({mode, topicId})`, `TOPICS_MODE_STORAGE_KEY` |
| `lib/topics/tree.ts` | add (optional) | Shared `buildTree`, `getTopicSubject`, `getBreadcrumb` moved from both views, no behaviour change |
| `app/topics/page.tsx` | modify | Becomes the server page: `<Suspense><TopicsWorkspace/></Suspense>`; old body moves to `TopicsEditView.tsx` |
| `app/topics/TopicsWorkspace.tsx` | add | Client. ProtectedRoute + Navigation, mode resolution/persistence, toggle bar, lifted state, deep-link and `action=new` handling |
| `app/topics/TopicsModeToggle.tsx` | add | Segmented control, two buttons (`aria-pressed`), labels "Read-only" / "Edit" |
| `app/topics/TopicsEditView.tsx` | add (moved from `page.tsx`) | All current `/topics` UI, minus ProtectedRoute/Navigation; accepts controlled `searchQuery`, `activeSubjectFilter`, `selectedTopicId`, `initialAction` props |
| `app/topics/TopicsReadView.tsx` | add (moved from `topics-view/page.tsx`) | All current `/topics-view` UI, minus wrappers; controlled props plus an "Edit" button on expanded cards via `onRequestEdit` |
| `app/topics/layout.tsx` | modify | Metadata: title "Topics", combined description |
| `app/topics-view/page.tsx` | replace | Server redirect shim to `/topics?mode=view` (+`topicId`) |
| `app/topics-view/layout.tsx` | delete | Metadata no longer needed |
| `lib/featureFlags.ts` | modify | Remove `navigation.topicsView`; reword `topics.viewPage` doc comment to "Read-only mode and mode toggle on /topics" |
| `app/components/Navigation.tsx` | modify | Remove the "View" link; keep "Topics" gated by `navFlags.topics && topics.enabled` |
| `app/page.tsx` | modify | Remove the "View" quick-action tile (~lines 433-442); keep "Topics" |
| `app/mock-interview/ProgressPanel.tsx` | modify | Link to `buildTopicsHref({ mode: "view", topicId: s.matchedTopic.id })` |
| `app/mock-interview/LearningPlanPanel.tsx` | modify | Same |
| `app/components/InterviewProgressWidget.tsx` | modify | Same |
| `app/sitemap.ts` | modify | Drop the `/topics-view` entry |
| `app/admin/page.tsx` | modify | Placeholder text example URL `/topics-view` -> `/topics` |
| `scripts/ingest-rag-content.js`, `RAG_CHAT_SETUP.md` | modify | Example URLs: replace `/topics-view` with `/topics` |
| `FEATURE_FLAGS.md` | modify | Reword `NEXT_PUBLIC_FF_TOPICS_VIEW`; remove `NEXT_PUBLIC_FF_NAV_TOPICS_VIEW` (note it is now ignored) |
| `docs/LLD.md` | modify | Pages list: drop `topics-view` |
| `.claude/skills/denotes-project/SKILL.md` | modify | Layout list: `topics (edit + read-only modes; /topics-view redirects)`; add `lib/topics/` to the lib list |
| `app/__tests__/...`, `app/components/__tests__/...`, `app/mock-interview/__tests__/...`, `lib/__tests__/...`, `lib/topics/__tests__/...`, `app/topics/__tests__/...`, `app/topics-view/__tests__/...` | add/modify | See test.md |

## Data Model
None. No collections or document shapes change.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| Existing `getTopics`, `getSubjects`, `getTopic`, `createTopic`, `updateTopic`, `deleteTopic`, `linkTopics`, `unlinkTopics`, `createSubject`, `updateSubject`, `deleteSubject` (`app/actions.ts`) | Yes (`getCurrentUserId()`, already user-scoped) | unchanged | unchanged |
| `/topics-view` (page route, server `redirect()`) | No (redirect only; `/topics` is protected by `ProtectedRoute`) | `?topicId` | 307 to `/topics?mode=view[&topicId=...]` |

No new server actions or API routes, so no new server error paths. If any are added during implementation, they must use `logError` from `lib/logger.ts` with a scope such as `action/<name>`, consistent with `app/actions.ts`. The existing client-side `console.error` in the views is retained as it is.

## UI
- Server component: `app/topics/page.tsx` and `app/topics-view/page.tsx`. Client components: workspace, toggle, both views (they need state and effects).
- Toggle bar: sticky strip under `Navigation`, containing a group labelled "Topics mode" with buttons "Read-only" and "Edit" (`aria-pressed`). Keyboard-operable (native buttons). Shows a short hint under Read-only ("Browse only. Switch to Edit to make changes.").
- Read-only: exactly the current `/topics-view` UI plus a small "Edit" button on expanded cards.
- Edit: exactly the current `/topics` UI. In Edit mode, a "Read-only" toggle option returns to browsing.
- Desktop and mobile nav both render the single "Topics" link from the same `navLinks` array, so no separate mobile change is needed.

## Feature Flag / Env
- No new flag. The merge replaces two existing pages with one and its main risk is routing, handled by the redirect. A kill switch for the new read-only mode already exists as `topics.viewPage` / `NEXT_PUBLIC_FF_TOPICS_VIEW` (default on): its meaning is repurposed to "Read-only mode and toggle on /topics". Off means Edit-only (the old `/topics` behaviour) and `/topics-view` redirects to `/topics`. It remains toggleable from the admin dashboard.
- `navigation.topicsView` / `NEXT_PUBLIC_FF_NAV_TOPICS_VIEW` is removed because there is no separate nav entry. Setting the env var has no effect, and stale DB flag docs are harmless (`mergeWithDefaults` / `listToggleableFlags` are derived from the static object). Documented in FEATURE_FLAGS.md.
- `topics.enabled` and `navigation.topics` continue to gate the single nav link.
- localStorage key `denotes.topics.mode` (not an env var).
