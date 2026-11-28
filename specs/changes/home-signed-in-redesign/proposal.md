# Proposal: home-signed-in-redesign

## Problem Statement
The signed-in home page (`app/page.tsx`, ~700 lines) is dominated by the AI assistant ("main stage"), with a thin quick-actions column and an Overview/Contributors column that show little. The user wants a redesigned, information-dense dashboard (approved mockups in `mockups/`) and **no assistant anywhere on the home page**.

## Goals
- Rebuild the signed-in home page as a dashboard (max-width ~1360px): greeting row with quick-create buttons, four stat tiles, a main column ("Continue where you left off", "Shared with you") and a right column ("Open tasks", "Interview progress").
- Remove the assistant from "/" for everyone: the embedded `RagChatMainStage`, the assistant tip, and (guest page) the "New: AI Assistant" badge, assistant tagline wording, the AI Assistant showcase section and the "AI Assistant" feature card.
- Keep the floating chat widget hidden on "/" (user decision) while it stays available on all other pages.
- Every section has loading, error and empty states; one failing data source never blanks the page.
- Works on phone (stacked layout, 2x2 quick-create, horizontally scrolling stat tiles, 44px targets).

## Non-Goals
- The signed-out/guest redesign (`mockups/Guest.dc.html` is recorded for a SEPARATE follow-up change). In this change the guest page only loses its assistant mentions.
- Changing RAG itself, its flag (`ragChat.enabled`), RAG server actions, `useRagChat`, `RagChatWidget` on other pages.
- New server actions, new routes, new query params on `/crud` or `/audio-notes`, or new Mongo fields.
- Navigation redesign (the mockup nav is illustrative; `Navigation` is untouched).
- A light/mono re-skin of the home page (see Background).

## Acceptance Criteria
- [ ] Signed in, "/" renders no assistant UI: no `RagChatMainStage`, no assistant tip, no "Ask AI" tiles, and no floating chat button, even when `ragChat.enabled` is true.
- [ ] On any other page (e.g. "/topics") with `ragChat.enabled` and a session, the floating chat button still renders.
- [ ] Guest "/" contains no "AI Assistant" badge, assistant tagline, showcase section or "AI Assistant" feature card regardless of `ragChat.enabled`; the other guest sections (hero, features, CTA, footer) still render.
- [ ] The greeting row shows today's date and "Good <part of day>, <first name>" (first name omitted if there is no name).
- [ ] Quick-create buttons: "New topic" links to `/topics?action=new` (primary style); "New task" links to `/crud`; "Record note" links to `/audio-notes`; "Practice interview" links to `/mock-interview`. No new query params are invented for `/crud` or `/audio-notes`.
- [ ] Each quick-create button is hidden when its flag is off: New topic = `topics.enabled`; New task = `notes.tasks`; Record note = `audioNotes.enabled`; Practice interview = `interview.enabled`.
- [ ] Four stat tiles, each a link: Topics (count + "N subjects") -> `/topics`; Open tasks (incomplete count + "N done") -> `/crud`; Shared with you (topic count + "from N people") -> `/shared-topics`; Interview average ("x.x / 10" + "N interviews") -> `/mock-interview?tab=progress`.
- [ ] Tile visibility follows flags: Topics hidden when `topics.enabled` is off; Open tasks hidden when `notes.tasks` is off; Shared hidden when `social.sharedTopics` is off; Interview tile hidden unless `interview.enabled` and `interview.progressTracking` are on.
- [ ] A tile whose data source fails shows "-" with an inline error hint (not zero); the other tiles and sections still render.
- [ ] "Continue where you left off" lists the 5 most recently updated own topics (by `updatedAt`, falling back to `createdAt`), each with subject colour dot, title, subject name (or "No subject"), and relative time, linking to `buildTopicsHref({ mode: "view", topicId })`; with `topics.viewPage` off it links to `/topics?topicId=<id>`; has an "All topics" link, a skeleton while loading, an error with Retry, and an empty state with a "Create your first topic" link.
- [ ] "Shared with you" shows up to 3 cards from `getSharedTopics` (newest share first) with sharer initials avatar, sharer name, relative time, title and a plain-text description excerpt; a "View all" link goes to `/shared-topics`; the existing "No shared topics yet" empty state (with "Find friends" -> `/friends`) is kept; skeleton and error-with-Retry states exist.
- [ ] "Open tasks" shows up to 4 incomplete tasks as labelled checkboxes; checking one calls `toggleTask(id, task.completed)` (current state, i.e. `false` for an open task; the action stores `!completed`), marks it completed optimistically (it stays in the list), and flips it back with an inline error if the action returns `success: false` or throws; a "+ N more" link to `/crud` appears when more than 4 are open; skeleton, error-with-Retry and an "All caught up" empty state exist.
- [ ] "Interview progress" (same gating as before: `interview.enabled && interview.homeProgress`) is a compact card showing latest score, a sparkline with an accessible label, "Revise next" chips (linking to the matched topic when there is one) and a learning-plan progress bar; it keeps its loading, error (Retry), partial-failure and empty states and its `progressTracking`/`learningPlan` gating and deep links.
- [ ] The old quick-actions column, the Overview column and the Contributors list are gone from the signed-in page.
- [ ] If `RagChatMainStage` has no remaining importer, `app/components/RagChatMainStage.tsx` is deleted; `RagChatWidget`, `useRagChat`, `ragChat` flag and RAG actions are unchanged apart from comments.
- [ ] Each section is a `<section>` labelled by a heading; stat tiles, quick-create buttons and list rows are real `<a>` links, task rows use real `<input type="checkbox">` with a label; every colour pairing is legible on the home page's own dark canvas in the dark, light and mono themes.
- [ ] On narrow viewports the quick-create buttons form a 2x2 grid, the stat tiles scroll horizontally, and interactive targets are at least 44px tall.
- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` pass.

## Background
- `app/page.tsx` is a `"use client"` page. It calls only `testDatabaseConnection` (guest hero badge) and `getSharedTopics` on the signed-in side; `InterviewProgressWidget` loads its own data via `getMyInterviewProgress` / `getMyLearningPlan`.
- Signed-in layout today: greeting, then `lg:grid-cols-[200px_1fr_240px]` = quick actions (Tasks/Topics/Mock interview + assistant tip) | `RagChatMainStage`, `InterviewProgressWidget`, shared feed | Overview (Shared, People) + Contributors.
- `RagChatWidget` returns null on "/" because the main stage lived there; its `OPEN_RAG_CHAT_EVENT` has no remaining dispatchers in the repo (grep: only the widget itself), so there are no home "Ask AI" tiles to remove. `lib/useRagChat.ts` comments mention the main stage.
- `/topics?action=new` is supported (`app/topics/TopicsWorkspace.tsx` reads `action`). `/crud` and `/audio-notes` read no query params, so those buttons link to the bare routes.
- Theme: `ThemeProvider` toggles `light | dark | mono` classes on `<html>`; `styles/globals.css` `.mono *` forces gradient from/to to `#000`. The home page hard-codes `bg-slate-950` and white text, so it is dark in every theme; only `Navigation` is theme-aware.
- Data available today: `getTopics()` (own topics, `updatedAt`, `subjectId`, newest-created first), `getSubjects()` (`color`, `title`), `getTasks()` (own or assigned; `completed`, newest first), `getSharedTopics()` (`sharedBy`, `sharedByName`, `topics`, `createdAt`), `getMyInterviewProgress()` (`trend`), `toggleTask(id, completed)` returning `{success, error}`.
- Mockups: `mockups/Main.dc.html` (signed-in desktop), `mockups/Phone.dc.html` (signed-in phone), `mockups/Guest.dc.html` (OUT OF SCOPE, kept for the follow-up guest-redesign change).
