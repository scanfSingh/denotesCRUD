# Proposal: admin-console-redesign

## Problem Statement
`/admin` (`app/admin/page.tsx`, 846 lines) is one long dark page that stacks hero, five big stat cards, Knowledge Base, Feature Flags and All Users. It is hard to scan and hard to operate:
- Finding a flag or user means scrolling past everything else, and the "Reset knowledge base" button sits next to "Ingest URLs" with only an inline arm/confirm toggle.
- Users are shown as expanding rows with no sort, no paging, and no unverified filter.
- Flags show only "Overridden", with no default value, no dependency hint, and no "changed only" view.
- Privileged actions (make/remove admin) have no confirmation. An admin can remove their own role or the last admin's role.
- Accessibility and theme gaps: the page uses gradients and `rounded-full` (both rewritten by the `.mono` theme rules in `styles/globals.css`), uses `text-slate-500` on dark, has no table header scopes, no live regions, and the admin check is client-side only (`router.push("/")`).

The user approved three mockups (`mockups/Main.dc.html` Users, `mockups/Flags.dc.html`, `mockups/Knowledge.dc.html`; summary in `mockups/canvas.json`) that turn it into an admin console. This spec implements them.

## Goals
- Admin console shell: compact header (logo, "Admin" badge, "Back to app") and a left sidebar (Overview, Users with count, Feature flags with "N changed", Knowledge base). Each section is its own route. Sidebar stacks above content on phones.
- Users: stat strip, search, All/Verified/Unverified/Admins segments with counts, sort, dense paged table, details side panel, admin role change behind a confirmation dialog.
- Feature flags: explainer, search, All / Changed-only filter, grouped sections, per-row default/dependency text, Override badge, Reset, accessible switch, "N changed of M flags" footer.
- Knowledge base: status card (`/api/rag/health`) with Re-check, "Add pages" form with live-region result, red Danger zone with confirmed reset.
- Overview: a minimal landing built only from existing data.
- Safer admin role changes: no self-removal, no removal of the last admin, no pretend-removal of env-configured admins.
- Admin enforcement moves server-side for the whole `/admin` tree (layout), on top of the existing per-action `isCurrentUserAdmin()` checks.
- Accessible and mono-safe (see Acceptance Criteria).

## Non-Goals
- No new data beyond what existing actions and routes return (one new boolean, `isEnvAdmin`, derived from the existing `ADMIN_EMAILS` list).
- No server-side paging or search (see design: client-side is correct at current scale; revisit at about 2,000 users).
- No fix for the per-user `countDocuments` fan-out in `getAllUsersForAdmin` (3 queries per user). Behaviour unchanged; noted as a follow-up.
- No light/dark/mono theming of the console: it stays a fixed dark console as today.
- No change to the RAG ingest pipeline, `/api/rag/ingest`, `/api/rag/chat`, or flag storage.
- No audit log, no user deletion, no new admin capabilities.
- No feature flag for the redesign (decision recorded in design.md).
- Masking: admin pages keep full emails (see `specs/changes/friends-email-masking/`). Nothing there changes.

## Acceptance Criteria
Shell and routing
- [ ] 1. `/admin` (Overview), `/admin/users`, `/admin/flags` and `/admin/knowledge` each render inside a shell with a header (logo, "Admin" badge, "Back to app" link to `/`) and a sidebar `role="navigation"` with links Overview, Users, Feature flags, Knowledge base. The link for the current route has `aria-current="page"`.
- [ ] 2. The sidebar shows the total user count next to Users and "N changed" next to Feature flags (hidden when N is 0). On a phone-width viewport the sidebar renders above the content (stacked), not beside it.
- [ ] 3. A signed-in non-admin visiting any `/admin/*` route sees an "Access denied" message (heading, explanation, link home) and none of the admin data or section content is rendered; the check happens in a server component (`app/admin/layout.tsx`), not in the browser. A signed-out visitor is redirected to `/login`.
- [ ] 4. Every admin server action still returns the unauthorized/empty result for a non-admin caller (`getAllUsersForAdmin`, `getAdminStats`, new/changed `setUserAdmin`, the three feature-flag actions, `adminIngestRagUrls`, `adminResetRagKnowledgeBase`, `getRagAdminStats`, and `GET /api/rag/health` returning 401).

Users
- [ ] 5. A stat strip shows Total users, Verified (with a percentage of total), Topics, Notes, Tasks, using `getAdminStats` values, at the top of every section.
- [ ] 6. A labelled search input filters by name or full email (case-insensitive substring). Segments All / Verified / Unverified / Admins show counts computed from the full user list and have `aria-pressed`. "Unverified" means `emailVerified` is not `true`, and Verified + Unverified = All.
- [ ] 7. A labelled Sort control offers Newest first, Oldest first, Most content (topics + notes + tasks, descending), Name A-Z. Users with no `createdAt` sort last for Newest/Oldest.
- [ ] 8. The table has `<th scope="col">` headers (User, Status, Topics, Notes, Tasks, Joined), shows avatar initials, name, full email, Verified/Unverified and Admin badges (text, not colour alone), counts and joined date. 25 rows per page with Previous/Next, "Showing X-Y of N", and the page resets to 1 when search, segment or sort changes.
- [ ] 9. Each row's user cell contains a real `<button>` (at least 44px tall). Activating it opens a details panel with a `<dl>`: name, full email, status, role, sign-in method, joined, last login, Topics, Notes, Tasks. The panel has a Close button that returns focus to the row's button.
- [ ] 10. The page states that full emails are shown because the page is admin-only.
- [ ] 11. "Make admin..." / "Remove admin..." opens a confirmation dialog naming the user and the consequence. Only the dialog's confirm button calls the server. Cancel, Escape and backdrop click close it without calling the server, and focus returns to the button that opened it.
- [ ] 12. Server rule: `setUserAdmin` refuses to remove the caller's own admin role ("You can't remove your own admin access. Ask another admin."), refuses to remove the last remaining admin, and refuses to remove a user who is admin through the `ADMIN_EMAIL` env var. For those users the panel shows the button disabled with an explanation instead. A refusal shows an error in a live region and changes nothing.
- [ ] 13. After a successful role change the table row, the Admins count and the panel reflect the new role without a manual reload.

Feature flags
- [ ] 14. The page shows a plain-language explainer, a labelled search input (matches label, key path, group), and an All / "Changed only (N)" segmented filter. Flags are grouped in sections with headings.
- [ ] 15. Each row shows a plain label, the key path, "default On/Off", dependency text where one exists, an "Override" badge only when the flag differs from its default, a Reset button only when overridden, and a switch with `role="switch"`, `aria-checked` and an accessible name containing the flag label.
- [ ] 16. Toggling calls `setFeatureFlagOverride(path, value)`; Reset calls `clearFeatureFlagOverride(path)`. The row updates immediately and rolls back with an error message on failure. Switching a flag back to its default removes the Override badge.
- [ ] 17. The footer reads "N changed of M flags" and the sidebar's "N changed" matches it after a change. Results of actions are announced in a live region.

Knowledge base
- [ ] 18. A status card calls `GET /api/rag/health` on load and on "Re-check", and shows one of: Connected (with chunks indexed and pending counts), Not configured (naming the env vars to set, no secret values), or Unreachable (non-OK response or network error). Re-check is disabled while loading.
- [ ] 19. "Add pages": a labelled textarea (one URL per line) and an "Add to knowledge base" button calling `adminIngestRagUrls`. Empty input shows an error without calling the server. The last-run result ("Last run: X of Y pages added, Z chunks stored", plus failed URLs as plain text) renders in a `role="status"` live region. Both are disabled while running and when status is Not configured.
- [ ] 20. A red "Danger zone" section holds "Reset knowledge base..." which opens a confirmation dialog. The copy says it removes every public page from the AI chat's knowledge base and that users' notes are kept. Only the dialog's confirm calls `adminResetRagKnowledgeBase`. Cancel/Escape do not, and focus returns to the opener. After success the status re-checks and the result is announced.
- [ ] 21. The "notes are kept" claim is true: `adminResetRagKnowledgeBase` calls `resetVectorStore()` with no namespace (only the public default namespace), never a `user:<id>` namespace, and never touches Mongo.

Overview
- [ ] 22. `/admin` shows the stat strip, a "Recent signups" list (up to 5, from `getAdminStats().recentUsers`, name, full email, joined date, each linking to `/admin/users`), a Knowledge base summary (status and chunk count, or "unavailable" if the lookup fails, never an error page), and a Feature flags summary ("N changed of M flags") with links to the sections.

Cross-cutting
- [ ] 23. Dialogs: `role="dialog"` (or `alertdialog` for reset), `aria-modal="true"`, labelled and described, focus moves into the dialog on open (to Cancel), Tab/Shift+Tab stay inside, Escape closes, focus returns to the opener (or the section heading if the opener unmounted). Closing is blocked while the action is pending.
- [ ] 24. Every interactive control (buttons, links in the sidebar, segments, switch, select, inputs, table row buttons, pagination) has a hit area of at least 44x44 CSS px (`min-h-11`, switch included).
- [ ] 25. Mono-safe: no source under `app/admin/` uses `rounded-full`, a `<nav>` element, gradient utilities, `text-slate-500`/`text-slate-600`, or the colour utilities the `.mono` block rewrites (`text|bg|border-(indigo|blue|purple)-(50|200|600)`, `text-(red|green)-(500|600|800)`, `bg-(red|green)-50`, `border-red-500`). Colours are solid. Focus uses `focus-visible:outline`, not rings.
- [ ] 26. No raw HTML sinks in `app/admin/**` (the `noRawHtmlSinks` guard still passes) and no `console.*` or logger call includes an email address.
- [ ] 27. `app/admin/page.tsx` still exists and does not contain the text `topics-view` (an existing docs test reads it).
- [ ] 28. Documentation: FEATURE_FLAGS.md gets one sentence on how the admin flag page presents defaults and dependencies (no new flag). `docs/LLD.md` admin section, if any, is updated to the new routes.

## Background
- Current page: client component; calls `isCurrentUserAdmin()` then `getAllUsersForAdmin()` + `getAdminStats()` in `useEffect`; non-admins are bounced with `router.push("/")` and briefly see an Access Denied card. `app/admin/layout.tsx` is a pass-through. The page renders `<Navigation />` and `<ProtectedRoute>` itself.
- `app/actions.ts` (~2636-2833): `isCurrentUserAdmin` (admin if email is in `ADMIN_EMAILS` = `[process.env.ADMIN_EMAIL || "admin@example.com"]` or `user.isAdmin === true`). `AdminUser` has `_id, email, name, provider, emailVerified, createdAt, lastLoginAt, isAdmin, topicsCount, notesCount, tasksCount`, all needed fields exist. `getAdminStats` returns totals plus `recentUsers` (5) and returns zeros for non-admins. `toggleUserAdmin` flips `isAdmin` blindly (`!targetUser.isAdmin`), has no self or last-admin guard, and for an `ADMIN_EMAIL` user flipping `isAdmin` has no effect because that user stays admin by email.
- `app/feature-flags-actions.ts`: `getFeatureFlagDashboard` returns `FeatureFlagRow { path, category, key, label, envDefault, override: boolean|null, effective }`. `override` is non-null only when the live value differs from the env default, so "overridden" and "changed" are the same thing. `label` is just the humanised key (e.g. "Enabled"), so group + label alone are ambiguous (the mockup says "Mock interviews"). Dependencies exist only as JSDoc comments in `lib/featureFlags.ts` and FEATURE_FLAGS.md, not as data. The `auth` category is not toggleable.
- `app/rag-actions.ts`: `getRagAdminStats`, `adminIngestRagUrls` (returns `IngestSummary { requested, fetched, chunksStored, failedUrls }`), `adminResetRagKnowledgeBase` (calls `resetVectorStore()` with no namespace; Upstash's un-namespaced `reset()` clears only the default namespace). `GET /api/rag/health` returns `{status:"ok"|"not_configured", configured, vectorCount?, pendingVectorCount?}`, 401 for non-admins, 500 on error. Personal notes live in `user:<id>` namespaces.
- `styles/globals.css` `.mono` rules: `.mono .rounded-full` forces black background and white text; `.mono nav` forces a white background; `.mono .bg-gradient-*` forces `#f5f5f5`; several indigo/blue/purple/red/green utilities are forced to black or light grey. The current admin page triggers all of these.
- Prior specs: `friends-email-masking` keeps admin actions unmasked on purpose. `auth-secret-fail-fast` has no admin implications. `friend-invites` adds `social.invites`, which appears automatically in the flag list (no admin code change needed).
- No test file covers the admin page today. `app/__tests__/topics-docs.test.ts` only reads `app/admin/page.tsx` and asserts it lacks `topics-view`.
