# Design: perf-home-load

## Approach
**Home (A).** Add one `"use server"` action `getHomeDashboard(request)` in a new file `app/home-actions.ts`. The client passes which sources are enabled (derived from feature flags, as `useHomeData` does today). The server runs the existing loaders concurrently with `Promise.allSettled` and returns, per section, a discriminated result `{ ok: true, data } | { ok: false }` or `{ idle: true }`. Existing actions (`getTopics`, `getSubjects`, `getTasks`, `getSharedTopics`, `getMyInterviewProgress`, `getJobReadyState`, `getReadinessSummary`) stay exported and unchanged; the aggregator calls them directly as plain async functions (same module-level auth via `getCurrentUserId()` inside each), so there is no new data-access path and no new auth logic. Readiness depends on job-ready state: the server awaits `getJobReadyState()` first inside its own promise, then calls `getReadinessSummary()` only when the readiness flag is on and `generation.status === "done"`, so it still runs in parallel with the other loaders. The server also validates the request flags against the static env flags where the underlying actions already do (they do their own flag checks), so a tampered request cannot enable a disabled feature.

`useHomeData` becomes one effect that issues a single `getHomeDashboard` call and fans the result into the same `Source<T>` shape (`status`, `data`, `reload`) for each field. Per-section `reload` re-calls only that section's existing action (individual reloads are rare user-initiated actions, so the old per-source fetcher is reused there) and updates only that section; `reloadTopics` reloads topics + subjects; a whole-call transport failure sets every enabled section to `error`. `jobReady` and `setJobReady`, `setTasks` keep their current semantics.

**Daily practice (A, decision).** `DailyPracticeCard` stays on its own `getTodayPractice` call. Joining it would require passing data via props, change its self-contained loading/hide-when-null behaviour and its tests, and the call can write (assign the day's question). Recorded as a follow-up; the waterfall drops from ~12-14 calls to ~5 (dashboard, daily practice, interview widget, whats-new, verification banner as applicable).

**Navigation (B).**
- WhatsNew: mount a single `<WhatsNew />` in `Navigation`, in one wrapper placed in the header row so it is visible at all breakpoints (the bell is small; the two clusters are `hidden md:flex` and `md:hidden`). If the visual order cannot be reproduced with one instance, fall back to lifting the fetch: a small shared hook/module-level in-flight promise so both instances share one `getWhatsNew` call. The acceptance criterion is "one `getWhatsNew` call per page", whichever is used. Prefer the single mount.
- Admin: decision is to **defer** `isCurrentUserAdmin()` until the profile dropdown or mobile menu is first opened (the only places `isAdmin` is rendered), then cache the boolean in component state. Rejected alternatives: putting `isAdmin` in the JWT (stale after admin grants/revocations until token refresh, touches `lib/auth.ts` callbacks and ADMIN_EMAIL verified-email rules, higher risk), and folding into the home aggregate (does not help non-home pages). Deferral is the least risky: no auth changes, same server check, and it removes the call from the initial waterfall. Admin pages and actions still call `isCurrentUserAdmin()` server-side as today; nothing about authorization changes.
- `EmailVerificationBanner` only calls `resendVerificationEmail` on click; it is not part of the waterfall. No change.

**Feature flags (C, D).** In `lib/featureFlagOverrides.ts`: module-level `cache: { value: FeatureFlags; expires: number } | null` with `TTL_MS = 30_000`. `getFeatureFlags()`: return cache if fresh; else `findOne({_id})`; if the doc is missing, seed with an upsert (`$setOnInsert`) and use the result; `mergeWithDefaults(doc.flags)`; store in cache. On DB error: return last cached value (even if expired) else rethrow so `getAllFeatureFlags` falls back to static defaults as today (keep the throw/fallback split; or return static defaults directly, the developer picks one and tests it). `setFeatureFlagValue` and `resetFeatureFlagValue` clear the cache after the write succeeds. Concurrent reads when the cache is cold may issue duplicate reads; acceptable (optionally share an in-flight promise). Other serverless instances can take up to 30s to see a change; document in `FEATURE_FLAGS.md` and as one line of copy in the admin flags page.

**D (force-dynamic).** `app/layout.tsx` stays `force-dynamic`: flags live in MongoDB and are per-request data, and making the root layout static would freeze flags until redeploy or require tag-based revalidation across every route. Not changed: no route-level caching overhaul. With C the layout's flag read is a memory hit in the common case and never a write. Update the layout comment to say so.

**TLS (E).** Remove `tlsAllowInvalidCertificates` and `tlsAllowInvalidHostnames` from `options` in `lib/mongodb.ts` (keep `appName`). **Rollback:** if Atlas connection fails after deploy, revert this commit. An env-var opt-in is explicitly NOT wanted. Add a `PRODUCTION_CHECKLIST.md` line (no secret-looking values; `productionChecklist.test.ts` forbids `KEY|SECRET|TOKEN|URI = value` patterns and `mongodb://` strings) to verify the app connects to Atlas after deploy (sign in, open home). Update the SKILL.md pitfall line.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `app/home-actions.ts` | add | `"use server"`; only async exports (`getHomeDashboard`); result types in `types/homeDashboard.ts` |
| `types/homeDashboard.ts` | add | request and per-section result types (type-only, not in the "use server" file) |
| `app/components/home/useHomeData.ts` | modify | single aggregated call, same returned shape |
| `app/components/Navigation.tsx` | modify | single WhatsNew; lazy admin check |
| `app/components/WhatsNew.tsx` | modify only if fallback dedupe is needed | |
| `lib/featureFlagOverrides.ts` | modify | findOne + seed, TTL cache, invalidation, error fallback |
| `app/feature-flags-actions.ts` | modify (if needed) | keep `getAllFeatureFlags` fallback consistent |
| `app/layout.tsx` | modify | comment only |
| `app/admin/components/FlagsClient.tsx` | modify | one line of copy about up to 30s propagation |
| `lib/mongodb.ts` | modify | remove TLS relaxations |
| `FEATURE_FLAGS.md` | modify | cache/propagation note |
| `PRODUCTION_CHECKLIST.md` | modify | verify Atlas connection after deploy |
| `.claude/skills/denotes-project/SKILL.md` | modify | update TLS pitfall line |
| `app/components/home/__tests__/useHomeData.readiness.test.ts`, `SignedInHome.jobready.test.tsx`, `app/components/__tests__/Navigation.test.tsx`, `Navigation.legacy.test.tsx`, `app/__tests__/home-page.test.tsx`, `app/__tests__/rag-flag-actions.admin.test.ts` | modify | move mocks to the new data source; assertions not weakened |
| new tests | add | see test.md |

## Data Model
None. The `settings` document `{ _id: "featureFlags", flags, updatedAt }` is unchanged.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getHomeDashboard` (`app/home-actions.ts`) | Yes, via the underlying loaders' `getCurrentUserId()`; signed-out returns empty/disabled sections | `{ topics, tasks, shared, interview, jobReady, readiness }` booleans | per-section `{ status: "idle" } \| { status: "ready", data } \| { status: "error" }` for topics, subjects, tasks, shared, interview (trend), jobReady, readiness |
| existing actions | unchanged | unchanged | unchanged |
| `isCurrentUserAdmin` | unchanged | none | boolean (now called lazily by Navigation) |

## UI
Client components only change data plumbing. `Navigation` stays a client component; one `WhatsNew` instance; admin link appears after the first menu open. No new routes.

## Feature Flag / Env
No new flag and no new env var. No env opt-in for TLS. Flag cache TTL is a code constant (30s), documented in FEATURE_FLAGS.md.

## Decisions Log (self-approved)
- Aggregator in a new "use server" file with only async exports; types live in `types/`.
- Daily practice left out of the aggregate (has a write and its own UX/tests).
- Admin check deferred to first menu open instead of JWT/aggregate.
- Root layout stays `force-dynamic`; flag read cached instead.
- Not changed: other routes' dynamic/caching settings, `InterviewProgressWidget`'s own `getMyInterviewProgress` call (possible follow-up to share the aggregate's interview result), mock-interview internals.
