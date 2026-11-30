# Design: admin-console-redesign

## Approach
Turn `/admin` into a small route tree under a server-rendered shell. `app/admin/layout.tsx` becomes an async server component that is the server-side gate (redirect signed-out users, render Access denied for non-admins and no children), then renders the header, sidebar and stat strip. Sections are pages. Data pages fetch on the server and pass serialisable props to focused client components that own interaction only (search, filter, sort, paging, selection, switches, dialogs). Pure logic (filter/sort/paginate/flag grouping/health parsing) lives in `lib/admin/*` so it is unit-testable without React. Every mutation still goes through an existing admin-gated server action; the only action changes are a safer role action and `revalidatePath("/admin", "layout")` so sidebar counts stay fresh.

### Decisions (each recorded with the reason)
1. **Sub-routes, not `?section=`.** `/admin`, `/admin/users`, `/admin/flags`, `/admin/knowledge`. Reasons: real links give `aria-current="page"`, native back/forward, and deep links to a section; each section fetches only its own data on the server (a `?section=` page would have to load users, flags and RAG together, which is today's problem); section code is split per route; `searchParams` on a single page would force dynamic rendering of everything. The existing `app/admin/page.tsx` path stays (Overview), which also keeps `topics-docs.test.ts` reading a real file.
2. **Overview is a real, minimal page, not a redirect.** The sidebar mockup has an Overview item and existing data supports it (stat strip, `recentUsers`, RAG summary, flag counts). It costs one server component and avoids landing admins on a table. Defined in "UI".
3. **Client-side search/filter/sort/paging.** `getAllUsersForAdmin` already returns every user. Segment counts (All/Verified/Unverified/Admins) and "Most content" sort need the whole list anyway, and an admin console for this app is in the hundreds of users. Server paging would add a new action, a total-count query and per-segment count queries for no user benefit. Known cost: that action runs 3 `countDocuments` per user. Revisit (aggregate counts, server paging) around 2,000 users; recorded as a follow-up, not done here.
4. **No feature flag.** The change is admin-only, replaces a page rather than adding an optional feature, and a runtime flag would let an admin lock themselves out of the very page that manages flags. Rollback is a git revert. `SKILL.md` convention 2 is consciously not applied; record this in the PR.
5. **Admin enforcement.** Server layout gate (render only) plus the existing per-action `isCurrentUserAdmin()` (real gate, because Next may run pages in parallel with layouts). `GET /api/rag/health` already returns 401.
6. **Own-role removal is blocked, not warned.** Server refuses; UI shows the button disabled with a reason ("Ask another admin"). Also blocked: removing the last admin, and removing an `ADMIN_EMAIL` env admin (it would silently do nothing today). Granting admin is always allowed. Not atomic (two admins removing each other at once could race); acceptable, documented in a code comment.
7. **Dark console regardless of theme.** The old page ignored light/dark/mono and was always dark. Keep that, with solid colours only. See "Theme safety".
8. **Verified means `emailVerified === true`.** Matches `getAdminStats` (`countDocuments({emailVerified: true})`) so the strip and the segment agree. Legacy docs with a missing field count as unverified.
9. **Segment counts are over the whole list**, not the search-filtered list, so the numbers stay stable while typing; "Showing X-Y of N" reflects search + segment.
10. **Flag dependencies and plain labels are a static map** (`lib/admin/flagMeta.ts`) because the data only exists as comments. A test pins every key in the map to a real flag path so it cannot drift silently. Unmapped flags (including future ones) fall back to the humanised label and no dependency text.

### Data derivation (mockup to existing data)
| Mockup element | Source |
| -------------- | ------ |
| Total / Verified / Topics / Notes / Tasks | `getAdminStats()` |
| Verified % | `Math.round(verified / total * 100)`, "0%" when total is 0 |
| Unverified count | `totalUsers - verifiedUsers` in the strip context; segment counts computed from the list (equal) |
| Admins count | `users.filter(u => u.isAdmin).length` |
| Per-user Topics/Notes/Tasks, "Most content" | `AdminUser.topicsCount/notesCount/tasksCount` (undefined treated as 0) |
| Status, Joined, Last login, Sign-in method | `emailVerified`, `createdAt`, `lastLoginAt`, `provider` |
| Flag default | `FeatureFlagRow.envDefault` |
| Flag "Override" / "N changed" | `override !== null` / count of those |
| Flag "M flags" | `rows.length` |
| Flag dependency text | `FLAG_META[path].needs` (new, static) |
| KB status, chunks, pending | `/api/rag/health`: `status`, `configured`, `vectorCount`, `pendingVectorCount` |
| "Chat provider configured" | `configured: true` (covers Upstash and Gemini/Groq key presence) |
| Last-run line | `IngestSummary` from `adminIngestRagUrls` (`fetched` of `requested`, `chunksStored`, `failedUrls`) |
| Sidebar Users count | `getAdminStats().totalUsers` |

Not derivable and therefore not shown: last ingest time or per-page index list from the server (only the client-side "last run" of the current session), pages-indexed count (health returns chunks, so it is labelled "chunks"), per-flag description beyond the static map.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| app/admin/layout.tsx | modify | Async server gate + shell (header, sidebar, stat strip). Replaces pass-through. |
| app/admin/page.tsx | rewrite | Overview. Must exist and must not contain `topics-view`. |
| app/admin/data.ts | add | `cache()` wrappers for stats and flag dashboard. |
| app/admin/users/page.tsx | add | Server page, passes users to client. |
| app/admin/flags/page.tsx | add | Server page, passes flag rows. |
| app/admin/knowledge/page.tsx | add | Renders `KnowledgeClient`. |
| app/admin/users/loading.tsx, app/admin/flags/loading.tsx | add | `role="status"` skeletons. |
| app/admin/components/ConfirmDialog.tsx | add | Shared accessible dialog. |
| app/admin/components/AdminSidebar.tsx | add | `usePathname` client component. |
| app/admin/components/StatStrip.tsx | add | Server `<dl>`. |
| app/admin/components/Switch.tsx | add | `role="switch"` button. |
| app/admin/components/UsersClient.tsx, UsersTable.tsx, UserDetailsPanel.tsx | add | Users UI. |
| app/admin/components/FlagsClient.tsx | add | Flags UI. |
| app/admin/components/KnowledgeClient.tsx | add | KB UI. |
| lib/admin/users.ts, flags.ts, flagMeta.ts, knowledge.ts | add | Pure helpers and static flag metadata. |
| app/actions.ts | modify | `AdminUser.isEnvAdmin`; add `setUserAdmin`; remove `toggleUserAdmin`. |
| app/feature-flags-actions.ts | modify | `revalidatePath("/admin", "layout")` after mutations; comment. |
| app/rag-actions.ts | modify | Revalidate after ingest/reset; comment. |
| app/api/rag/health/route.ts | none | Already admin-only, shape sufficient. |
| lib/featureFlags.ts, lib/featureFlagOverrides.ts | none | Read via `listToggleableFlags` only. |
| styles/globals.css | none | Admin avoids the selectors instead of editing global mono rules. |
| app/__tests__/topics-docs.test.ts | none | Still passes (file exists, no `topics-view`). |
| FEATURE_FLAGS.md, docs/LLD.md | modify | Short notes (see tasks). |
| app/admin/__tests__/*, lib/admin/__tests__/*, app/__tests__/actions.admin.test.ts | add | See test.md. |
| specs/changes/admin-console-redesign/mockups/ | add | Copies of the approved mockups. |

## Data Model
None. No collection or index changes. `users.isAdmin` and `users.updatedAt` are written exactly as today. `AdminUser` gains the derived, non-persisted `isEnvAdmin?: boolean`.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| getAllUsersForAdmin() (existing, +`isEnvAdmin`) | `isCurrentUserAdmin()` else `[]` | none | `AdminUser[]` (full emails, admin-only by design) |
| getAdminStats() (existing, `recentUsers` +`isEnvAdmin`) | `isCurrentUserAdmin()` else zeros | none | totals + `recentUsers` |
| setUserAdmin(targetUserId, makeAdmin) (new, replaces `toggleUserAdmin`) | `isCurrentUserAdmin()` | user id string, boolean | `{success: true}` or `{success: false, error}`. Errors: "Unauthorized", "User not found", "You can't remove your own admin access. Ask another admin.", "You can't remove the last admin.", "This user is an admin through the ADMIN_EMAIL setting and can't be changed here.", "Failed to update admin status". |
| getFeatureFlagDashboard / setFeatureFlagOverride / clearFeatureFlagOverride (existing) | `isCurrentUserAdmin()` | unchanged | unchanged (+ revalidate on mutation) |
| getRagAdminStats / adminIngestRagUrls / adminResetRagKnowledgeBase (existing) | `isCurrentUserAdmin()` | unchanged | unchanged (+ revalidate) |
| GET /api/rag/health (existing) | `isCurrentUserAdmin()`, 401 otherwise | none | `{status, configured, vectorCount?, pendingVectorCount?}` or `{error}` (500) |

Role rule detail: `makeAdmin === true` on an existing admin is a no-op success. `makeAdmin === false` order of checks: not found, env admin, self, last admin. "Last admin" counts users with `isAdmin: true` or an `ADMIN_EMAILS` email, excluding the target.

KB reset claim verified in code: `adminResetRagKnowledgeBase` calls `resetVectorStore()` with no argument, so `scopedIndex(undefined)` returns the base index and Upstash `reset()` clears only the default namespace (the public pages). Personal notes are indexed in `user:<id>` namespaces and also live in Mongo. Chat may answer from fewer sources until pages are added again.

## UI
Server by default; `"use client"` only for interaction (sidebar active state, users, flags, knowledge, dialog, switch).

**Shell.** Header: `Logo`, "Admin" badge (rectangular), "Back to app" link to `/` (the global `Navigation` is not rendered inside `/admin`). Below: a responsive grid, `flex-col` on small screens (sidebar stacked above content as a horizontal wrapped list) and `md:flex-row` with a fixed-width sidebar from `md`. Sidebar is `<div role="navigation" aria-label="Admin sections">`. `StatStrip` sits above `children`. Page heading is `<h1>` per section.

**Access denied.** Card with `<h1>Access denied</h1>`, one sentence, link to `/`. Replaces the old emoji card; status code remains 200 (accepted).

**Overview.** Stat strip (from layout); "Recent signups" `<ul>` (name, full email, joined date, link to `/admin/users`); "Knowledge base" card (status text and chunk count from `getRagAdminStats()` in try/catch, "Status unavailable" on failure, link to `/admin/knowledge`); "Feature flags" card ("N changed of M flags", link to `/admin/flags`). A dependency failure in any card shows that card's fallback, never an error page.

**Users.** `<h1>`, note "Full emails are shown here because this page is admin-only." Controls row: `<label>` + `<input type="search">`; `role="group" aria-label="Filter users"` with four buttons (`aria-pressed`, label and count in text); `<label>` + `<select>` Sort. `<div role="status" aria-live="polite">` announces "N users match". Table: `<table>` with `<caption class="sr-only">`, `<thead>` `<th scope="col">` for User, Status, Topics, Notes, Tasks, Joined. User cell: `<button aria-expanded aria-controls="user-details">` containing avatar initials (rounded-lg), name, email; the selected row also gets a visible highlight plus text, not colour only. Counts right-aligned with tabular numerals. Pagination: Previous/Next buttons, "Showing 26-50 of 112". Empty state "No users match" with a Clear filters button. Details panel (`<section id="user-details" aria-labelledby>`): `<dl>` rows, Close button, and "Admin access" block: explanation text plus "Make admin..." / "Remove admin..." (disabled with reason text for self, last admin, env admin). Desktop: panel beside the table; phone: below the table and focus moved to its heading when opened. Role dialog copy: Make: "Give {name} admin access? Admins can see every user's full email, change feature flags and reset the knowledge base." Remove: "Remove admin access from {name}? They will lose access to this console immediately." Error from the action appears in the panel inside `role="alert"`; success in the live region.

**Flags.** Explainer paragraph from the mockup. `<label>` search; segmented All / "Changed only (N)" (`aria-pressed`). Each group is `<section aria-labelledby>` with `<h2>` and a `<ul>`. Row: label, `<code>` key path, text "default On/Off", dependency text ("Needs: Mock interviews" and, when a needed flag is currently off, "(currently off)"; env needs such as "Needs GEMINI_API_KEY or GROQ_API_KEY"), "Override" badge (text), Reset button (only when overridden), `Switch` named by label (`aria-label="{Group}: {label}"`). Footer "N changed of M flags. Changes apply to everyone right away." When the filter yields nothing: "No flags match". Optimistic update with rollback and a `role="alert"` message; pending rows disable their switch and Reset.

**Knowledge base.** Status card: state text (Connected / Not configured / Unreachable, text not colour only), chunks and pending counts, Re-check button (disabled and "Checking..." while loading), checked-at time. Not configured text lists the env var names `UPSTASH_VECTOR_REST_URL`, `UPSTASH_VECTOR_REST_TOKEN` and `GEMINI_API_KEY` or `GROQ_API_KEY` and points to RAG_CHAT_SETUP.md. Add pages: `<label>` textarea, button, a persistent `<p role="status" aria-live="polite">` for the last-run line; failed URLs rendered as plain text list. Danger zone: `<section>` with a red solid border (`border-red-400`), heading "Danger zone", explanation (reset removes every public page from the AI chat's knowledge base; chat can't answer from them until re-added; users' notes are kept), and the "Reset knowledge base..." button (`bg-red-700 text-white`, white-on-red contrast passes). Dialog tone danger, `alertdialog`, confirm label "Reset knowledge base".

**ConfirmDialog behaviour.** Rendered inline with fixed overlay (no portal needed for tests). Initial focus on Cancel; Tab and Shift+Tab cycle among focusable children; Escape and backdrop click call `onCancel` unless pending; on close, focus goes to `returnFocusRef.current` if connected, else to the nearest section `<h1>` (`tabIndex={-1}`). Background gets `aria-hidden` through `inert` on the shell main wrapper while open (best effort, guarded for browsers without `inert`).

**Theme safety.** Verified against `styles/globals.css` `.mono` rules, which are why these are banned under `app/admin/`:
- `.mono .rounded-full` (black bg, white text, `!important`): kills avatars, badges, switch thumb. Use `rounded-md`/`rounded-lg`.
- `.mono nav` (white bg, `!important`): a dark `<nav>` would show light text on white. Use `<div role="navigation">`.
- `.mono .bg-gradient-*` forced `#f5f5f5`: old page gradient. Use solid `bg-slate-950`/`bg-slate-900`.
- `text-red-500/600/800`, `text-green-500/800`, `bg-red-50`, `bg-green-50`, `border-red-500`, and `*-(indigo|blue|purple)-(50|200|600)` are remapped to black or light grey. Use `text-red-300`, `text-emerald-300`, `bg-red-950`, `border-red-400`, `text-indigo-300` etc. on the dark surface.
- `.mono button:focus` sets a black ring/border: invisible on dark, so use `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white` (outline is not overridden).
- Secondary text is `text-slate-300` or lighter; never `text-slate-500`/`600` on dark. Status is always conveyed by text as well as colour.

**Privacy and logging.** Full emails render in the DOM for admins only (same as today). No `console.*`; no new `logError` metadata containing emails or names. Error strings returned to the client contain no personal data. React escapes all strings; no raw HTML sinks.

## Feature Flag / Env
No feature flag (decision 4). No new env vars. Existing env referenced in copy only (names, no values): `ADMIN_EMAIL`, `UPSTASH_VECTOR_REST_URL`, `UPSTASH_VECTOR_REST_TOKEN`, `GEMINI_API_KEY`, `GROQ_API_KEY`. FEATURE_FLAGS.md gets a one-sentence update; no flag table row added.
