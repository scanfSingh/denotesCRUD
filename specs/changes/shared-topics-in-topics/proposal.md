# Proposal: shared-topics-in-topics

## Problem Statement
Topics that friends share with the user live on a separate page (`/shared-topics`, nav link "Shared"). The user has to leave Topics to read them, and the Shared page has its own, older UI (cards, contributor sidebar) that does not match the Topics workspace (navigator, list/tree, reader). The request: show shared content inside Topics and remove the Shared tab.

## Goals
- Shared topics appear in the Topics workspace as a distinct, labelled source ("Shared with me") in the navigator's picker, in both Read and Edit modes.
- Each shared topic shows who shared it and when.
- Shared topics are always read-only for the recipient (no edit, delete, link, sub-topic, share controls; never part of the share selection), in both modes.
- Deep links work: `/topics?mode=view&shared=1` opens the Shared source and `/topics?topicId=<id>` (plus `&shared=1`) opens a shared topic. The server's share relation (recipient + accepted friend) is the only way a shared id resolves.
- The Shared nav link and the `/shared-topics` page are removed; `/shared-topics` redirects to the new location, preserving `topicId`. Every inbound link is updated.
- A failure to load shared topics never breaks the user's own topics; loading, error (with retry) and empty states exist for the shared source.

## Non-Goals
- No new collections, no new share/unshare semantics, no change to `shareTopics` / `getSharedTopics` / `getSharedTopicsByMe` behaviour.
- No unshare UI (see Background: it does not exist today, nothing is lost).
- No copying/forking of a shared topic into the user's own topics.
- No change to the home "Shared with you" section's data loading; only its links change.
- No change to the Share modal itself.

## Acceptance Criteria
- [ ] The navigation bar has no "Shared" link, whatever the value of `NEXT_PUBLIC_FF_NAV_SHARED`.
- [ ] Visiting `/shared-topics` redirects to `/topics?mode=view&shared=1`; `/shared-topics?topicId=X` redirects to `/topics?mode=view&shared=1&topicId=X`.
- [ ] No source file links to `/shared-topics` except the redirect page itself (home SharedWithYou "View all" and cards, home stat tile, guest page nav, sitemap, `sendTopicSharedEmail` link all point to `/topics...`).
- [ ] In the Topics navigator subject picker (Read and Edit modes) there is a "Shared with me (n)" option when `social.sharedTopics` is on; it is absent when the flag is off.
- [ ] "All topics", subject and "Unassigned" options and their counts contain only the user's own topics; the header/stat line counts (subjects, topics, root, linked) exclude shared topics.
- [ ] Selecting "Shared with me" lists shared topics grouped by sharer; each row shows the sharer name and the share date.
- [ ] Selecting a shared topic opens it in the reader showing a visible "Shared by <name> on <date> · read-only" notice, announced to assistive tech (`role="status"`).
- [ ] In Read mode the reader for a shared topic has no "Edit" button. In Edit mode a shared topic opens in a read-only pane with no form fields, no Save, Delete, Add sub-topic, Link, or Share controls.
- [ ] Toggling Read to Edit while a shared topic is selected keeps it selected, read-only; it never opens an editor.
- [ ] Shared topics have no selection checkbox and are not in "Select all" / the Share modal's topic set in Edit mode.
- [ ] `?topicId=<id>` resolves first against the user's own topics, then against `getSharedTopics()` results only; an id that is neither is ignored (no content shown). A non-friend/unshared id never renders.
- [ ] A rejected or failed shared-topics load shows an inline error with a "Retry" button inside the Shared source only; own topics still load and render.
- [ ] Shared source with zero shares shows an empty state explaining how sharing works with a link to `/friends`.
- [ ] Loading state is shown for the Shared source while shared topics load, without blocking own topics.
- [ ] Nothing in the new UI uses colour alone for state; every new class has a `dark:` pair and uses the existing indigo/gray palette (the `darkMode.guard` test passes).
- [ ] The Info drawer of the user's own topic shows "Shared with <names>" when the topic has been shared (read-only indicator, uses `getSharedTopicsByMe`); nothing is shown when not shared or when that load fails.
- [ ] Feature flags: `featureFlags.navigation.sharedTopics` and `NEXT_PUBLIC_FF_NAV_SHARED` are removed; `social.sharedTopics` now gates the Shared source in Topics (and the home section/tile as before); FEATURE_FLAGS.md reflects this.

## Background
Findings from exploration:
- `app/shared-topics/page.tsx` is a client page. It only shows topics shared WITH me (`getSharedTopics`), grouped by contributor, with search and a card grid. It has NO "shared by me" view and NO unshare/manage action. `getSharedTopicsByMe` exists in `app/actions.ts` but nothing in the UI calls it; there is no unshare action at all. So no existing capability is lost by removing the page; the Info-drawer "Shared with" indicator is an additive improvement.
- `getSharedTopics()` (`app/actions.ts`) authenticates with `getCurrentUserId()`, returns only shares where the user is the recipient AND the sharer is an accepted friend, and returns populated topics (`_id`, title, description, linkedTopics, parentTopicId, createdAt, updatedAt) plus `sharedByName` and `createdAt`. It swallows errors and returns `[]`. Shared topics have no `subjectId`.
- `getTopic(id)` is scoped to `userId`, so shared ids never resolve through it.
- Topics workspace: `TopicsWorkspace` holds mode/search/subject filter/selected id and passes them to `TopicsReadView` and `TopicsEditView`, each loading `getTopics()`/`getSubjects()` itself. `TopicNavigator` has the subject `<select>` (All / subjects / Unassigned) plus `StatLine`. `TopicsEditView` renders `ShareTopicsModal` and a multi-select; `InfoDrawer` shows sub-topics, dates and Delete for a saved own topic.
- Inbound links to `/shared-topics`: `app/components/Navigation.tsx` (nav link), `app/components/home/SharedWithYou.tsx` (View all + each card), `app/components/home/StatTiles.tsx` (tile), `app/page.tsx` (guest nav), `app/sitemap.ts`, `lib/email.ts` (`sendTopicSharedEmail` CTA), `revalidatePath("/shared-topics")` in `app/actions.ts` (two places), `docs/LLD.md`, `.claude/skills/denotes-project/SKILL.md`, existing tests in `app/components/home/__tests__/` and `app/__tests__/home-page.test.tsx`. RAG loaders do not reference the route (`lib/rag/loader.ts` only mentions "shared topic pages" in a comment).
