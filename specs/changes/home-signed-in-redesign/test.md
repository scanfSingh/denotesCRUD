# Test Plan: home-signed-in-redesign

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Signed-in "/" has no assistant UI | With `ragChat.enabled: true`, no "Ask"/"assistant" text, no chat button; `RagChatMainStage` module is not imported (no mock needed) | app/__tests__/home-page.test.tsx | next-auth, actions, flags, Navigation |
| 2 | Floating widget hidden on "/", shown elsewhere | `usePathname` "/" -> renders nothing; "/topics" -> button present; flag off or signed out -> nothing | app/components/__tests__/RagChatWidget.test.tsx | next/navigation, next-auth, FeatureFlagsProvider, `@/lib/useRagChat` |
| 3 | Guest page has no assistant content | Guest with `ragChat.enabled: true`: no "New: AI Assistant", no "AI Assistant" heading/feature, no assistant tagline; hero, features, CTA and footer remain | app/__tests__/home-page.test.tsx | same |
| 4 | Greeting row | "Good <part of day>, Test" and a date string; no name -> no trailing comma (fake timers for the hour) | app/components/home/__tests__/GreetingRow.test.tsx, lib/home/__tests__/summary.test.ts | fake timers |
| 5 | Quick-create hrefs | New topic `/topics?action=new`, New task `/crud`, Record note `/audio-notes`, Practice interview `/mock-interview` | GreetingRow.test.tsx | flags |
| 6 | Quick-create flag gating | Each link absent when its flag (`topics.enabled`, `notes.tasks`, `audioNotes.enabled`, `interview.enabled`) is false | GreetingRow.test.tsx | flags |
| 7 | Four tiles with links and captions | Values/captions computed from fixtures ("38"/"4 subjects", open/done, shared + "from 2 people", "7.2 / 10"/"6 interviews"); each link href correct | app/components/home/__tests__/StatTiles.test.tsx; lib/home/__tests__/summary.test.ts | none (props) |
| 8 | Tile flag gating | Tiles hidden per flag; interview tile hidden when `progressTracking` off; hidden sources are not fetched (actions not called) | home-page.test.tsx | actions mocks |
| 9 | Failed source degrades one tile | `getTasks` rejects -> Open tasks tile shows "-" + error hint; other tiles and sections render | home-page.test.tsx | actions mocks |
| 10 | Continue list | 5 most recent by `updatedAt` (fallback `createdAt`), subject name/"No subject", colour dot, relative time, href via `buildTopicsHref`; `viewPage` off -> `/topics?topicId=`; skeleton, error+Retry, empty with create link | app/components/home/__tests__/ContinueList.test.tsx; summary.test.ts (`recentTopics`, `formatRelativeTime`) | none (props) / fake timers |
| 11 | Shared with you | 3 cards max, initials avatar, name, relative time, plain-text excerpt (HTML stripped), View all -> `/shared-topics`; existing empty state ("No shared topics yet", Find friends -> `/friends`); skeleton; error+Retry | app/components/home/__tests__/SharedWithYou.test.tsx; home-page.test.tsx | none (props) |
| 12 | Open tasks optimistic + rollback | Shows <= 4 open tasks as labelled checkboxes; click -> checkbox is checked at once (task stays in the list as completed) and `toggleTask(id, false)` called (current state); `{success:false}` and thrown error -> checkbox flipped back to unchecked with alert; "+ N more" -> `/crud`; empty "All caught up"; skeleton; error+Retry | app/components/home/__tests__/OpenTasksCard.test.tsx | `@/app/actions` toggleTask |
| 13 | Interview progress compact card | Latest score, sparkline `img` with label, Revise-next chips (matched topic link `/topics?mode=view&topicId=t1`), plan progressbar; loading, error+Retry, partial failure, empty CTA; gating by `progressTracking`/`learningPlan`; deep links | app/components/__tests__/InterviewProgressWidget.test.tsx | interview actions, flags, TrendChart real |
| 14 | Widget gating on home | Rendered only when `interview.enabled && homeProgress`; otherwise zero progress/plan calls | home-page.test.tsx | actions mocks |
| 15 | Old columns gone | No "Quick actions", "Overview", "Contributors" text; no `a[href="/topics-view"]` | home-page.test.tsx | same |
| 16 | `RagChatMainStage` deleted, RAG untouched | File absent; `RagChatWidget`/`useRagChat` still import cleanly (covered by criterion 2 test); verified by `tsc`/build | npx tsc --noEmit, npm run build | n/a |
| 17 | Structure / a11y | Each section found via `getByRole("region", {name})` (heading-labelled); tiles/buttons are links; checkboxes found by `getByRole("checkbox", {name})` | home-page.test.tsx + section tests | same |
| 18 | Helper correctness | `getFirstName`, `getGreeting` boundaries (5/12/18), `formatRelativeTime` buckets and invalid input, `getInitials`, `stripHtml`, `taskSummary`, `sharedSummary` (de-dup, distinct sharers), `interviewAverage` rounding/empty | lib/home/__tests__/summary.test.ts | fake timers |
| 19 | Build/type/test gate | `tsc`, full Jest, `build` pass | reviewer-run | n/a |

### Selectors that change
home-page.test.tsx:
- REMOVE: `jest.mock("@/app/components/RagChatMainStage")`.
- Mock of `@/app/actions` must now also export `getTopics`, `getSubjects`, `getTasks`, `toggleTask` (existing: `testDatabaseConnection`, `getSharedTopics`); `@/app/interview-progress-actions` is also called by the stat tile hook.
- "has a Topics tile and no link to /topics-view": `a[href="/topics"]` still matches (tile + "All topics" links); keep the `/topics-view` absence assertion. Prefer `getByRole("link", { name: /topics: \d+/i })`.
- "toggles topic cards with Enter and Space and exposes aria-expanded": DELETE (shared cards are now links, no `role="button"`/`aria-expanded`). Replace with: card is a link named by the topic title to `/shared-topics`.
- "shows skeletons while loading and an empty state": `getAllByTestId("shared-skeleton")` kept (same test id on the Shared section skeleton); `findByText(/no shared topics yet/i)` and the Find friends link kept; `getByRole("link", { name: /view all shared topics/i })` CHANGES to `getByRole("link", { name: /^view all$/i })` -> `/shared-topics` (only shown when there are shared topics; the empty state keeps only Find friends).
- Interview widget tests: `findByText("Interview progress")` now matches the `<h2>` only (keep one heading with that text; the Details link must not repeat it exactly).
- Guest tests unchanged except the mock for `ragChat` should remain `enabled: true` and new assertions are added for criterion 3. "gives feature icons different accent colours" (`div.w-12.h-12`) must still pass after removing the AI card.
- Flags mock must add `topics`, `notes`, `audioNotes`, `social` groups (default all enabled); the current mock only has `ragChat` and `interview`.

InterviewProgressWidget.test.tsx:
- "shows stats and a sparkline with 2+ scored sessions": `findByText("Sessions")`, `getByText("3")`, `getByText("6.7/10")` (average) go away (Sessions/Average tiles dropped); assert latest score text (e.g. "8.0"/"8/10" per final markup) and `getByRole("img", { name: /score trend/i })` (regex because the label now includes values).
- "omits the sparkline with a single scored session": wait on the latest score instead of `findByText("Sessions")`.
- "lists up to 3 weakest topics...": remove the Weakest-topics heading assertions; keep the Revise next assertions but query chips (`getByRole("heading", {name: "Revise next"})` then its list items); the "Open topic: <title>" link name is kept or becomes the chip's accessible name (decide in impl; the href `/topics?mode=view&topicId=t1` is unchanged).
- "skips the progress action and hides topic sections when progressTracking is off": `queryByText("Weakest topics")` assertion becomes trivially true (keep or drop); `getByText("Sessions").nextSibling` assertion removed.
- "skips the plan action ... learningPlan is off" and "treats missing flag keys as off": replace `findByText("Sessions")` anchors with another stable anchor (heading + latest score).
- Unchanged: skeleton (`progress-skeleton`, aria-busy), empty CTA "Start a mock interview", plan "2 of 5 done" + progressbar, "Create your plan" link, Retry flow, partial-failure alerts, "View progress"/"Open learning plan" links and their flag hiding.

## Notes
- Cannot be unit-tested (recorded as explicit gaps): visual fidelity to the mockups, the 1360px max-width and grid proportions, horizontal scroll feel and 44px target sizes (jsdom has no layout; assert the `min-h-11`/`overflow-x-auto` classes at most), colour contrast in dark/light/mono (manual check in the browser with each theme).
- Criterion 16 (file deleted) is verified by `tsc`/build and a reviewer file-existence check, not a Jest test.
- Relative-time and greeting tests must use `jest.useFakeTimers().setSystemTime(...)`; never depend on the real clock.

## Implementation notes (software-developer)
- **Spec correction, `toggleTask`:** `toggleTask(id, completed)` stores `!completed` (the argument is the task's *current* state; see `app/crud/page.tsx`). Completing an open task therefore calls `toggleTask(id, false)`, not `toggleTask(id, true)` as written in proposal/design/criterion 12. `OpenTasksCard` and its tests use `task.completed` (false). Passing `true` would have been a silent no-op.
- Optimistic update keeps the task in the shared list with `completed: true` (so position survives rollback and the tile counts move). Per the user decision, a ticked task also stays visible in the Open tasks card, checked and line-through/muted, until the page is left or refreshed; unticking calls `toggleTask(id, true)` to reopen it; failure reverts it and shows the alert. This matches criterion 12 ("checkbox stays visible and checked").
- Mockup deviations: solid `bg-indigo-600` + `border-white/20` instead of gradients; avatars use solid 900/100 colour pairs; phone tiles use `min-w-[160px]` (spec) not the mockup's 112px; quick-create icons are hidden on phone (as in Phone mockup); subject line kept visible on phone rows.
- Gaps (jsdom, as recorded above): visual fidelity, 1360px/grid proportions, scroll feel, 44px sizes (only `min-h-11`/`overflow-x-auto` classes asserted), contrast per theme.
- Criterion 16: `RagChatMainStage.tsx` removed with `git rm` (staged deletion, nothing committed).
