# Design: shared-topics-in-topics

## Approach
Add "Shared with me" as a third kind of source in the existing Topics workspace instead of a page. It is a special value of the existing `activeSubjectFilter` (`"shared"`, never a valid Mongo id) so no new state plumbing is needed between `TopicsWorkspace` and the views. Own-topic logic (counts, stats, tree, sort, selection, share set) is untouched: shared topics are kept in a separate array and never merged into `topics`.

A new pure helper module `lib/topics/shared.ts` flattens `SharedTopic[]` (from `getSharedTopics`) into `SharedTopicItem[]` (a `Topic` plus `sharedBy`, `sharedByName`, `sharedAt`), de-duplicates by topic id (newest share wins, same rule as `sharedSummary` in `lib/home/summary.ts`), filters by search text, and groups by sharer. A small hook `useSharedTopics(enabled)` (in `app/topics/useSharedTopics.ts`) calls `getSharedTopics()` independently of `getTopics()`/`getSubjects()` and exposes `{ items, status: "idle"|"loading"|"ready"|"error", reload }`. A thrown/rejected call sets `error`; the own-topics load is a separate effect so one cannot break the other. (Note: `getSharedTopics` itself swallows server errors and returns `[]`; only transport/action rejections surface as `error`. This is accepted, since the spec says to reuse the action unchanged.)

Read-only is enforced structurally, not by hiding buttons: a shared topic is rendered by new components (`SharedTopicReader` for both modes, reusing the `TopicReader` body styling) that have no edit/delete/link/share props at all. `TopicsEditView` never passes a shared topic to `EditorPane`/`InfoDrawer`; when the filter is `"shared"` its main pane renders `SharedTopicReader` and the multi-select, "Select all", Add topic and Share controls are not rendered for the shared list. Switching mode with a shared topic selected keeps `selectedTopicId`; each view resolves it in its own list first, then in the shared list.

Deep link URL shape: `/topics?mode=view&shared=1` opens the Shared source; `&topicId=<id>` selects a topic. `shared=1` is a hint only: resolution is always own-first then server-verified shared list, so `topicId` alone also works for a shared topic and a forged id resolves to nothing. When the user selects the Shared source or a shared topic, `TopicsWorkspace` keeps `shared=1` in the URL via `router.replace` (same mechanism as `changeMode`). Because the shared list only ever comes from `getSharedTopics()` (recipient + accepted-friend check on the server), no new server check is needed and no id can leak; no new action takes a client-supplied topic id for shared reads.

Flag decision: no new flag. `social.sharedTopics` (`NEXT_PUBLIC_FF_SHARED_TOPICS`, default on) already means "shared topics feature visible"; it now gates the Shared source in Topics in addition to the home section/tile. `navigation.sharedTopics` (`NEXT_PUBLIC_FF_NAV_SHARED`) is removed because the link no longer exists. `topics.sharing` stays as-is (gates the guest "Share with friends" card; sharing itself is unchanged). The `/shared-topics` redirect is unconditional so old bookmarks and already-sent emails never 404. Setting `social.sharedTopics=false` hides the source; the redirect then lands on plain Topics with `shared=1` ignored.

Share-by-me visibility: `InfoDrawer` gets an optional `sharedWith?: string[]` prop. `TopicsEditView` loads `getSharedTopicsByMe()` once (non-blocking, errors ignored) and maps topic id to recipient names. Manage/unshare is out of scope because the codebase has no unshare action (see proposal Background).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/topics/shared.ts | add | `SharedTopicItem`, `flattenShared`, `filterShared`, `groupBySharer`, `SHARED_FILTER = "shared"`, `buildSharedHref` |
| lib/topics/mode.ts | modify | `buildTopicsHref` accepts `shared?: boolean` and emits `shared=1` |
| app/topics/useSharedTopics.ts | add | client hook wrapping `getSharedTopics` with status/reload |
| app/topics/components/SharedTopicList.tsx | add | grouped-by-sharer list; rows are real buttons showing title, sharer, date |
| app/topics/components/SharedTopicReader.tsx | add | read-only reader with `role="status"` notice "Shared by X on DATE, read-only"; breadcrumb-less; linked chips only to topics in the shared list |
| app/topics/components/SharedState.tsx | add | loading / error+Retry / empty (link to `/friends`) blocks |
| app/topics/components/TopicNavigator.tsx | modify | optional `sharedCount?: number` prop adds `<option value="shared">Shared with me (n)</option>` after Unassigned; hides subject options menu for the shared filter |
| app/topics/components/InfoDrawer.tsx | modify | optional `sharedWith` prop: "Shared with A, B" line |
| app/topics/TopicsReadView.tsx | modify | use hook; when filter is `"shared"` render shared list and `SharedTopicReader`; own stats/counts unchanged; resolve deep link own-first then shared |
| app/topics/TopicsEditView.tsx | modify | same for Edit mode: shared list read-only, no select checkboxes, no Add/Select-all/Share, no EditorPane; load `getSharedTopicsByMe` for Info drawer |
| app/topics/TopicsWorkspace.tsx | modify | read `shared=1`; initial filter `"shared"` when present and flag on; write `shared=1` when filter is shared; drop it otherwise |
| app/shared-topics/page.tsx | replace | server component: `redirect()` to `/topics?mode=view&shared=1[&topicId=...]` |
| app/shared-topics/layout.tsx | delete | metadata no longer needed |
| app/components/Navigation.tsx | modify | remove Shared link |
| lib/featureFlags.ts | modify | remove `navigation.sharedTopics`; update `social.sharedTopics` doc comment |
| FEATURE_FLAGS.md | modify | remove `NEXT_PUBLIC_FF_NAV_SHARED`; reword `NEXT_PUBLIC_FF_SHARED_TOPICS` |
| app/components/home/SharedWithYou.tsx | modify | "View all" -> `/topics?mode=view&shared=1`; card -> `/topics?mode=view&shared=1&topicId=<c.id>` |
| app/components/home/StatTiles.tsx | modify | tile href -> `/topics?mode=view&shared=1` |
| app/page.tsx | modify | remove guest "Shared" nav link |
| app/sitemap.ts | modify | remove `/shared-topics` entry |
| lib/email.ts | modify | CTA href -> `/topics?mode=view&shared=1` |
| app/actions.ts | modify | drop the two `revalidatePath("/shared-topics")` calls (keep `/topics`) |
| docs/LLD.md, .claude/skills/denotes-project/SKILL.md | modify | page list: remove shared-topics, mention shared source in topics |
| app/components/home/__tests__/*, app/__tests__/home-page.test.tsx | modify | update asserted hrefs |
| app/topics/__tests__/*, app/topics/components/__tests__/* | modify/add | see test.md |

## Data Model
None. No new collections or fields. Client-only type:
```ts
interface SharedTopicItem extends Topic { sharedBy: string; sharedByName: string; sharedAt?: Date | string }
```
Shared topics have no `subjectId`; they are never subject-filtered.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| getSharedTopics (existing, unchanged) | yes (`getCurrentUserId`, recipient + accepted friend) | none | `SharedTopic[]` |
| getSharedTopicsByMe (existing, now used by Info drawer) | yes | none | `SharedTopic[]` |
| /shared-topics (page) | no (redirect only) | optional `topicId` search param | 307/308 redirect to `/topics?mode=view&shared=1[&topicId=]` |

The redirect must only forward `topicId` after validating it as a 24-char hex string (else drop it) to avoid open-redirect/param injection; it builds the URL with `URLSearchParams`.

## UI
- Navigator picker: new option "Shared with me (n)" (n = deduped count). Native `<select>` keeps keyboard/AT behaviour. In both modes the stat line stays own-only; the Shared source shows its own line "n shared by m people" in place of the topics heading.
- Shared list (client component, shared by both views): section per sharer (`<h3>` with initials avatar `aria-hidden`, name), rows are `<button>` with `aria-current` when selected, title, and meta "Shared by NAME · DATE" (via `formatTopicDate`). Min touch target `min-h-11 md:min-h-9`, `FOCUS_RING` from `components/styles.ts`.
- Reader: reuses typography of `TopicReader`; notice banner uses existing neutral/indigo palette pairs, e.g. `bg-indigo-50 dark:bg-indigo-900/30 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800`, plus a lock glyph and the words "read-only" (not colour alone), mono-safe. Phone: same Back/Escape dialog pattern as `TopicReader`. Prev/Next within the shared list kept.
- Edit mode: shared list identical (read-only); header "Add topic" stays enabled (creates an own topic, then leaves Shared source). No checkboxes; "Select all" hidden while the filter is shared.
- Description HTML is already rendered via `dangerouslySetInnerHTML` in the old page and own reader; reuse whatever sanitising the own reader does (do not render shared HTML more permissively).
- States: loading spinner + "Loading shared topics..." (`role="status"`), error `role="alert"` with "Retry" button, empty with `/friends` link. Own-topics states are unchanged and independent.
- Server vs client: all new components are client components (consumed from existing client views).

## Feature Flag / Env
- Removed: `NEXT_PUBLIC_FF_NAV_SHARED` / `featureFlags.navigation.sharedTopics`.
- Reused: `NEXT_PUBLIC_FF_SHARED_TOPICS` (`featureFlags.social.sharedTopics`, default on) gates the Shared source; `NEXT_PUBLIC_FF_TOPICS` still gates Topics.
- No new env vars. Reasoning recorded above ("Flag decision").
- Test selector changes: nav link text "Shared" gone; home `a[href="/shared-topics"]` assertions become `/topics?mode=view&shared=1...`; `TopicNavigator` select gains an option; new test ids: `shared-list`, `shared-notice`.
