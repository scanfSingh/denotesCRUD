# Tasks: admin-console-redesign

## Implementation Checklist

### Types and pure logic
- [x] 1. `app/actions.ts`: add `isEnvAdmin?: boolean` to `AdminUser`; set it in `getAllUsersForAdmin` and `getAdminStats.recentUsers` from `ADMIN_EMAILS.includes(user.email)`. No other behaviour change, no new logging.
- [x] 2. Create `lib/admin/users.ts` (pure): `userContentCount`, `isVerified` (`emailVerified === true`), `segmentCounts(users)`, `filterUsers(users, {query, segment})`, `sortUsers(users, sort)`, `paginate(items, page, pageSize)` (clamps), `initials(name)`, `formatJoined(date)` (`Intl.DateTimeFormat("en-GB", {dateStyle: "medium", timeZone: "UTC"})`, "Unknown" for missing/invalid), `verifiedPercent(verified, total)`.
- [x] 3. Create `lib/admin/flags.ts` (pure): `groupFlags(rows)`, `filterFlags(rows, {query, changedOnly})`, `changedCount(rows)`, `applyFlagChange(rows, path, value)` (sets `effective`; `override = value === envDefault ? null : value`), `resetFlagRow(rows, path)`, `describeDependencies(path, rows)`.
- [x] 4. Create `lib/admin/flagMeta.ts`: `FLAG_GROUP_LABELS` (category to heading), `FLAG_META: Record<path, { label?: string; needs?: string[]; needsEnv?: string }>` transcribed from the JSDoc comments in `lib/featureFlags.ts` (for example `interview.jobReadyVerdict` needs `interview.enabled` and `interview.progressTracking`; `ragChat.enabled` needs Upstash and Gemini/Groq env; `jobReady.interviewFeedback` needs four flags). Plain labels for flags whose humanised key is ambiguous (`interview.enabled` is "Mock interviews", `social.invites` is "Friend invites", every `*.enabled`). Paths not in the map fall back to the existing `FeatureFlagRow.label`.
- [x] 5. Create `lib/admin/knowledge.ts` (pure): `parseUrlLines(text)`, `describeHealth(response | error)` returning `{state: "connected"|"not_configured"|"unreachable", chunks?, pending?}`, `describeIngestResult(summary)`.

### Server actions / API
- [x] 6. `app/actions.ts`: add `setUserAdmin(targetUserId: string, makeAdmin: boolean)` returning `{success, error?}`. Order: `isCurrentUserAdmin()`; validate `ObjectId.isValid`; load target; when `makeAdmin` is false: reject env admins, reject self (`getCurrentUserId()`), reject if no other effective admin remains (`countDocuments({ _id: {$ne: target}, $or: [{isAdmin: true}, {email: {$in: ADMIN_EMAILS}}] })` equals 0); set `isAdmin` and `updatedAt`; `revalidatePath("/admin", "layout")`. Remove `toggleUserAdmin` (only the old page calls it). Error strings never contain email or id.
- [x] 7. `app/feature-flags-actions.ts`: after a successful `setFeatureFlagOverride` / `clearFeatureFlagOverride`, call `revalidatePath("/admin", "layout")` so the sidebar "N changed" refreshes. Update the file's header comment to point at `/admin/flags`.
- [x] 8. `app/rag-actions.ts`: header comment points at `/admin/knowledge`; after reset and ingest call `revalidatePath("/admin", "layout")` (Overview summary). Behaviour otherwise unchanged. `getRagAdminStats` stays (used by the Overview summary).

### Components (`app/admin/components/`)
- [x] 9. `ConfirmDialog.tsx` (client): props `{open, title, description, confirmLabel, tone: "default"|"danger", pending, onConfirm, onCancel, returnFocusRef}`. `role="dialog"` (`alertdialog` for danger), `aria-modal`, `aria-labelledby`/`aria-describedby`, focus to Cancel on open, Tab trap, Escape and backdrop cancel (ignored while pending), focus return, solid colours, no `rounded-full`.
- [x] 10. `StatStrip.tsx` (server): five stats from `getAdminStats`, Verified with percentage; `<dl>` markup.
- [x] 11. `AdminSidebar.tsx` (client, uses `usePathname`): `<div role="navigation" aria-label="Admin sections">` (not `<nav>`), links with `aria-current`, count badges (rectangles, not `rounded-full`), stacked on small screens.
- [x] 12. `Switch.tsx` (client): `<button role="switch" aria-checked>` with a 44px hit area, visible On/Off text, rectangular track.
- [x] 13. `UsersClient.tsx` (client): search, segments, sort, table, pagination, selection state (selected id), live region, and the admin note. Split table (`UsersTable.tsx`) and `UserDetailsPanel.tsx` (dl plus role action using `ConfirmDialog` and `setUserAdmin`).
- [x] 14. `FlagsClient.tsx` (client): explainer, search, All/Changed-only segments, grouped sections, rows, optimistic toggle with rollback, Reset, footer, live region.
- [x] 15. `KnowledgeClient.tsx` (client): status card with `fetch("/api/rag/health", {cache: "no-store"})` and Re-check, Add pages form, result live region, Danger zone with `ConfirmDialog`.

### Pages and layout
- [x] 16. `app/admin/data.ts`: `cache()`-wrapped `getAdminStatsCached`, `getFlagDashboardCached` so the layout and pages share one fetch per request.
- [x] 17. `app/admin/layout.tsx` (server, async): `getCurrentUserId()` null leads to `redirect("/login")`; `isCurrentUserAdmin()` false renders the Access denied card (no `children`); otherwise render header (`Logo`, "Admin" badge, "Back to app" link), `AdminSidebar` (counts from cached stats and flags), `StatStrip`, then `children`. Wrapper uses solid classes (`bg-slate-950 text-slate-100`).
- [x] 18. `app/admin/page.tsx`: rewrite as the Overview server component (recent signups, KB summary in try/catch, flags summary). Must not contain the string `topics-view`.
- [x] 19. `app/admin/users/page.tsx`: server component, `getAllUsersForAdmin()` passed to `UsersClient`.
- [x] 20. `app/admin/flags/page.tsx`: server component, `getFlagDashboardCached()`; on `{success:false}` render an error message, otherwise `FlagsClient`.
- [x] 21. `app/admin/knowledge/page.tsx`: server component rendering `KnowledgeClient`.
- [x] 22. Add `loading.tsx` for `app/admin/users`, `flags` (simple skeleton text with `role="status"`).

### Tests
- [x] 23. Write the tests in test.md (pure libs first, then actions, then components, then the static guard).
- [x] 24. Confirm no existing test references removed selectors (see test.md "Old admin selectors"), run `npx tsc --noEmit`, `npm test`, `npm run build`.

### Docs
- [x] 25. FEATURE_FLAGS.md: one sentence under the admin dashboard note describing defaults, Override and Reset on `/admin/flags`. Check `docs/LLD.md` for admin mentions and update routes. No new env vars.

## Notes
- Order: 1-5 before everything; 6 before 13; 9 before 13, 14, 15; 16 before 17-20.
- Do NOT use `rounded-full`, `<nav>`, gradients, `text-slate-500`, or the colour utilities listed in acceptance criterion 25 anywhere under `app/admin/`. Use `rounded-md`/`rounded-lg` for avatars, badges and the switch.
- `revalidatePath("/admin", "layout")` re-runs the layout and the current page on the server. Client components keep their own state (`useState(initial)` ignores later prop changes), except `UsersClient`, which must derive the selected user from props by id so a role change shows up.
- Dates cross the server/client boundary as `Date` objects; `createdAt` and `lastLoginAt` can be missing on legacy users.
- Layouts do not stop sibling pages from running, so the actions' own admin checks are the real gate. The layout check only controls what is rendered.
- Never put emails in logs, error strings, `aria-label` text sent to analytics, or URLs. Email in the DOM is fine (admin-only).
