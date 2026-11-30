# Test Plan: admin-console-redesign

Stack: Jest + React Testing Library (`getByRole` > `getByTestId` > `getByText`) for components, plain Jest (`@jest-environment node`) for `lib/` and actions. Mock `@/lib/mongodb`, `@/lib/auth`, `@/lib/logger`, `@/lib/rag/vectorStore`, `@/lib/rag/ingest`, `fetch`, and `next/cache`, `next/navigation`. Never hit real services.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Shell and routes | `AdminSidebar` renders a `navigation` landmark named "Admin sections" with 4 links; the link matching `usePathname()` has `aria-current="page"`, others do not; header has "Admin" badge and "Back to app" link with `href="/"` | app/admin/__tests__/AdminSidebar.test.tsx, app/admin/__tests__/layout.test.tsx | `next/navigation` usePathname |
| 2 | Sidebar counts | Users link shows the count; Feature flags shows "3 changed", and nothing when 0; sidebar root has a stacking class (`flex-col` before `md:flex-row`) | AdminSidebar.test.tsx | none |
| 3 | Server-side gate | layout: no user id leads to `redirect("/login")`; non-admin renders "Access denied" and does NOT render children or call stats/flag actions; admin renders children | app/admin/__tests__/layout.test.tsx | `@/app/actions` (getCurrentUserId, isCurrentUserAdmin, getAdminStats), `next/navigation` redirect, `@/app/feature-flags-actions` |
| 4 | Actions stay gated | each admin action returns the unauthorized/empty result and performs no DB write or vector call when `isCurrentUserAdmin` is false; health route returns 401 | app/__tests__/actions.admin.test.ts, app/__tests__/rag-flag-actions.admin.test.ts, app/api/rag/health/__tests__/route.test.ts | mongodb, auth, vectorStore, ingest, featureFlagOverrides |
| 5 | Stat strip | five labelled values with thousands separators; Verified shows percent; 0 users shows 0% (no NaN) | app/admin/__tests__/StatStrip.test.tsx, lib/admin/__tests__/users.test.ts (`verifiedPercent`) | none |
| 6 | Search and segments | `filterUsers` matches name or email case-insensitively and trims; `segmentCounts` all = verified + unverified; `emailVerified: undefined` and a Date value count as unverified; admins segment; UI buttons expose `aria-pressed` and counts; search input has an accessible name | lib/admin/__tests__/users.test.ts, app/admin/__tests__/UsersClient.test.tsx | none |
| 7 | Sort | newest/oldest by `createdAt` with missing dates last; most content = topics+notes+tasks desc with undefined as 0 and createdAt tiebreak; name A-Z case-insensitive; stable and non-mutating | lib/admin/__tests__/users.test.ts | none |
| 8 | Table and paging | `columnheader` cells have `scope="col"`; initials, status and Admin badge text present; 60 users gives 25 rows on page 1, "Showing 1-25 of 60", Next shows 26-50; changing search/segment/sort resets to page 1; page clamps when results shrink | UsersClient.test.tsx, lib/admin/__tests__/users.test.ts (`paginate`, `initials`, `formatJoined`) | none |
| 9 | Row selection and panel | each row has a `button`; clicking opens a region with `dl` terms (Email shows full address, Topics/Notes/Tasks, Last login "Never" when missing, Joined "Unknown" when missing); Close returns focus to that row's button | UsersClient.test.tsx | none |
| 10 | Admin-only email note | text "Full emails are shown here because this page is admin-only." is present | UsersClient.test.tsx | none |
| 11 | Role dialog | clicking "Remove admin..." opens a dialog naming the user; `setUserAdmin` not called until the confirm button is clicked, then called with `(id, false)`; Cancel, Escape and backdrop do not call it; focus returns to the opener | UsersClient.test.tsx, app/admin/__tests__/ConfirmDialog.test.tsx | `@/app/actions` setUserAdmin |
| 12 | Role guards | `setUserAdmin(false)` for self returns the self error and does not `updateOne`; for the last admin returns the last-admin error; for env admin returns the env error; granting always works; promote/demote of another admin with another admin remaining updates `isAdmin` and `updatedAt` and revalidates `/admin` layout; invalid ObjectId returns an error; UI disables the button and shows the reason for self, env and last-admin cases and shows the server error in `role="alert"` | app/__tests__/actions.admin.test.ts, UsersClient.test.tsx | mongodb (findOne, countDocuments, updateOne), `@/lib/auth` / getCurrentUserId, `next/cache` |
| 13 | UI reflects role change | after a successful action and rerender with new props the row shows the Admin badge and the Admins segment count increments | UsersClient.test.tsx | setUserAdmin |
| 14 | Flags layout and filter | explainer text, search by label, key path and group; "Changed only (N)" shows only overridden rows; empty state; groups render as headings | lib/admin/__tests__/flags.test.ts, app/admin/__tests__/FlagsClient.test.tsx | none |
| 15 | Flag row content | row shows label, key, "default Off/On", dependency text from meta (including "(currently off)" when the needed flag is off), Override badge only when `override !== null`, Reset only when overridden, `getByRole("switch", {name})` with `aria-checked` matching `effective` | FlagsClient.test.tsx, lib/admin/__tests__/flags.test.ts (`describeDependencies`) | none |
| 16 | Flag actions | toggling calls `setFeatureFlagOverride(path, !effective)` and updates `aria-checked` immediately; failure rolls back and shows an alert; Reset calls `clearFeatureFlagOverride(path)` and removes the badge; toggling back to default clears Override (`applyFlagChange`) | FlagsClient.test.tsx, flags.test.ts | `@/app/feature-flags-actions` |
| 17 | Flag footer and live region | footer "2 changed of 5 flags" updates after toggle; result text is inside a `role="status"` element | FlagsClient.test.tsx | feature-flags actions |
| 18 | KB status | mock fetch to `/api/rag/health`: `{status:"ok", configured:true, vectorCount:10, pendingVectorCount:0}` shows Connected and counts; `not_configured` shows env var names and no values; non-OK or rejected fetch shows Unreachable; Re-check refetches and is disabled while loading; fetch is called with `cache: "no-store"` | lib/admin/__tests__/knowledge.test.ts (`describeHealth`), app/admin/__tests__/KnowledgeClient.test.tsx | global fetch |
| 19 | Add pages | empty input shows an error and does not call `adminIngestRagUrls`; lines are trimmed and blanks dropped (`parseUrlLines`); success text "Last run: 2 of 3 pages added, 40 chunks stored" and failed URLs appear inside the `status` live region; controls disabled while pending and when not configured; server error shown | KnowledgeClient.test.tsx, knowledge.test.ts | `@/app/rag-actions`, fetch |
| 20 | Reset dialog | "Reset knowledge base..." opens an `alertdialog` whose text contains "notes are kept"; action not called until confirm; Cancel/Escape do not call it; success triggers a health refetch and a status message; focus returns to the opener | KnowledgeClient.test.tsx, ConfirmDialog.test.tsx | rag-actions, fetch |
| 21 | Reset keeps notes | `adminResetRagKnowledgeBase()` as admin calls `resetVectorStore` exactly once with NO arguments, never with a `user:` namespace; Mongo is not touched; non-admin never calls it | app/__tests__/rag-flag-actions.admin.test.ts | vectorStore, ingest, mongodb |
| 22 | Overview | Overview shows up to 5 recent users with full emails and links to `/admin/users`, the KB summary with chunk count, and "N changed of M flags"; when `getRagAdminStats` rejects it shows "Status unavailable" and still renders everything else | app/admin/__tests__/overview.test.tsx | `@/app/admin/data`, `@/app/rag-actions` |
| 23 | Dialog a11y | `role` is dialog/alertdialog with `aria-modal`, name and description; focus starts on Cancel; Tab from last control wraps to first and Shift+Tab from first wraps to last; Escape closes; Escape and backdrop ignored while `pending`; focus returns to opener, or to the heading when the opener unmounted | ConfirmDialog.test.tsx | none |
| 24 | 44px targets | every `button`, `link`, `switch`, `searchbox`/`textbox`, `combobox` rendered by the admin components has a class matching `/min-h-11/` (jsdom has no layout, so class presence is asserted; real size is a manual check) | app/admin/__tests__/targets.test.tsx | none |
| 25 | Mono-safe | static scan of every non-test file under `app/admin/` fails on `rounded-full`, `<nav`, `bg-gradient`, `text-slate-(500\|600)`, `(text\|bg\|border)-(indigo\|blue\|purple)-(50\|200\|600)`, `text-(red\|green)-(500\|600\|800)`, `bg-(red\|green)-50`, `border-red-500`, `ring-(indigo\|blue)-500` | app/admin/__tests__/monoSafe.test.ts | fs |
| 26 | No sinks, no email logging | `noRawHtmlSinks.test.ts` still passes unchanged; scan of `app/admin/` for `console\.`; `setUserAdmin` and `getAllUsersForAdmin` with a sentinel email: no `logError`/`logger` argument serialises to a string containing the sentinel, and returned error strings do not contain it | lib/security/__tests__/noRawHtmlSinks.test.ts (existing), monoSafe.test.ts, actions.admin.test.ts | logger |
| 27 | page.tsx stays | existing `app/__tests__/topics-docs.test.ts` still passes | app/__tests__/topics-docs.test.ts (existing, unchanged) | none |
| 28 | Docs | FEATURE_FLAGS.md mentions the admin flags page defaults/Override/Reset; no new table row | app/admin/__tests__/docs.test.ts (small fs assertion) | fs |
| - | Flag metadata integrity | every `FLAG_META` key and every `needs` entry is a real path in `listToggleableFlags()`; every `FLAG_GROUP_LABELS` key is a toggleable category; `describeDependencies` handles missing meta | lib/admin/__tests__/flagMeta.test.ts | none |
| - | `isEnvAdmin` | `getAllUsersForAdmin` sets `isEnvAdmin` true only for the `ADMIN_EMAIL` user and `isAdmin` stays true for it | actions.admin.test.ts | mongodb |

## Old admin selectors (removed or changed)
There is no existing test for the old admin page, so nothing breaks except one file dependency:
- `app/__tests__/topics-docs.test.ts` reads `app/admin/page.tsx`. Keep the file and keep it free of `topics-view` (criterion 27).
Visible strings and controls from the old page that no longer exist (use these when searching docs or manual QA scripts):
| Old | New |
| --- | --- |
| "Loading admin panel..." spinner and emoji "Access Denied" card, client `router.push("/")` | server layout Access denied card (`<h1>Access denied</h1>`), no redirect |
| Hero banner and five large stat cards | compact `StatStrip` `<dl>` in the shell |
| Placeholder "Search users..." | `<label>` "Search users" on `type="search"` |
| Filter select/buttons all/verified/admin | segment buttons All / Verified / Unverified / Admins with counts (`aria-pressed`) |
| Expanding rows with Topics/Notes/Tasks | table columns plus details panel |
| "Make Admin" / "Remove Admin" inline buttons | "Make admin..." / "Remove admin..." with confirm dialog (`setUserAdmin`) |
| "Ingest URLs" / "Ingesting..." | "Add to knowledge base" |
| Inline arm-then-confirm reset button | "Reset knowledge base..." in Danger zone plus `alertdialog` |
| "Overridden" badge | "Override" badge |
| `aria-label="Toggle {label}"` checkbox-style switch | `role="switch"` named "{Group}: {label}" |
| Ingest success banner "Ingested X/Y URL(s) into N chunk(s)." | "Last run: X of Y pages added, N chunks stored" in `role="status"` |
| `toggleUserAdmin(id)` | `setUserAdmin(id, makeAdmin)` |

## Notes
Gaps that cannot be unit-tested (the reviewer records these as explicit gaps):
- Criterion 2 (phone stacking) and 24 (real 44px size): jsdom has no layout. Tests assert class names only; confirm visually at about 375px and 1280px.
- Criterion 25 beyond the static scan: the actual `.mono` rendering (contrast, visible switch thumb, readable sidebar) needs a manual check with the mono theme selected, plus dark and light to confirm the console looks identical.
- Criterion 3 "none of the data is rendered": the test proves children and data actions are not invoked from the layout; sibling page execution is covered by criterion 4's per-action gates.
- Focus order and screen reader announcements (live regions) are asserted structurally (roles, `aria-live`), not by a real assistive technology.
- Criterion 13/18: Next's `revalidatePath` refresh path is mocked; the end-to-end refresh is a manual check with a real admin and a second admin.
- Rendering async server components in Jest: test the layout and overview by calling the async function and rendering the returned element, with child client components mocked or rendered shallowly.
