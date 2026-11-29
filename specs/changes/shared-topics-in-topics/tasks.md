# Tasks: shared-topics-in-topics

## Implementation Checklist
- [x] lib/topics/shared.ts: add `SharedTopicItem`, `SHARED_FILTER`, `flattenShared` (dedupe, newest share first), `filterShared`, `groupBySharer`
- [x] lib/topics/mode.ts: extend `buildTopicsHref` with `shared?: boolean`
- [x] app/topics/useSharedTopics.ts: hook returning `{ items, status, reload }`, independent of own-topic loading
- [x] app/topics/components/SharedState.tsx: loading, error (Retry) and empty (link to /friends) blocks
- [x] app/topics/components/SharedTopicList.tsx: grouped list of buttons with sharer + date
- [x] app/topics/components/SharedTopicReader.tsx: read-only reader with `role="status"` notice, Prev/Next, phone Back/Escape
- [x] app/topics/components/TopicNavigator.tsx: `sharedCount` prop and "Shared with me (n)" option
- [x] app/topics/components/InfoDrawer.tsx: optional `sharedWith` indicator
- [x] app/topics/TopicsReadView.tsx: integrate shared source, own-first deep link resolution, own stats unchanged
- [x] app/topics/TopicsEditView.tsx: integrate shared source read-only (no EditorPane, no checkboxes, no Select all), load `getSharedTopicsByMe` for Info drawer
- [x] app/topics/TopicsWorkspace.tsx: parse and write `shared=1`, initial filter, flag gating via `featureFlags.social.sharedTopics`
- [x] app/shared-topics/page.tsx: replace with server redirect (validate `topicId` as 24-hex); delete app/shared-topics/layout.tsx
- [x] app/components/Navigation.tsx: remove the Shared link
- [x] lib/featureFlags.ts and FEATURE_FLAGS.md: remove `navigation.sharedTopics` / `NEXT_PUBLIC_FF_NAV_SHARED`; reword `social.sharedTopics`
- [x] app/components/home/SharedWithYou.tsx, StatTiles.tsx: update hrefs (use `buildTopicsHref`)
- [x] app/page.tsx: remove guest "Shared" nav link
- [x] app/sitemap.ts: remove `/shared-topics` entry
- [x] lib/email.ts: update CTA href in `sendTopicSharedEmail`
- [x] app/actions.ts: remove the two `revalidatePath("/shared-topics")` calls
- [x] Update existing tests whose selectors/hrefs change (home SharedWithYou, StatTiles, SignedInHome.jobready, home-page, TopicNavigator, TopicsWorkspace)
- [x] Add new tests per test.md
- [x] docs/LLD.md and .claude/skills/denotes-project/SKILL.md: update page list
- [x] Final grep: `grep -rn "shared-topics" app lib docs` returns only the redirect page and its test

## Notes
- Order: lib helpers, hook, components, views, workspace, redirect, then inbound links and flags, then docs.
- Never merge shared items into the `topics` array used by `computeTopicStats`, `countBySubject`, `buildTree`, selection or `ShareTopicsModal`.
- Keep `/shared-topics` redirect unconditional (old emails and bookmarks).
- `getSharedTopics` swallows server errors into `[]`; do not change it here. The error state covers rejected calls only.
- Do not add an unshare action in this change.
- Existing `darkMode.guard.test.ts` scans topics components: every new colour class needs a `dark:` pair.
