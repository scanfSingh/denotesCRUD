# Proposal: perf-home-load

## Problem Statement
Page loads are slow, most visibly the signed-in home. No live timings exist (Vercel Hobby keeps 1h of logs), so the causes below come from code reading:

1. The signed-in home fires roughly 12-14 client-invoked server actions after hydration. Next.js App Router runs client-invoked server actions one at a time, so they form a serial waterfall. Sources: `useHomeData` (getTopics, getSubjects, getTasks, getSharedTopics, getMyInterviewProgress, getJobReadyState, getReadinessSummary), `DailyPracticeCard`, `JobReadyCard`, `Navigation` (`isCurrentUserAdmin`), `EmailVerificationBanner`, and `WhatsNew` mounted twice in `Navigation` (desktop and mobile clusters), each calling `getWhatsNew`.
2. The root layout is `force-dynamic` and on every request calls `getAllFeatureFlags` -> `getFeatureFlags()`, which does a `findOneAndUpdate` upsert (a write) with no caching.
3. `lib/mongodb.ts` sets `tlsAllowInvalidCertificates` and `tlsAllowInvalidHostnames` to `true`. This is a security issue; the owner approved fixing it in this change.

## Goals
- Collapse the home data waterfall into one server round trip that runs the loaders in parallel on the server.
- Keep per-section failure isolation, flag gating and per-section reload exactly as today.
- Fetch "What's new" once per page, and take the admin check off the initial-load path.
- Make the feature-flag read cheap: plain read plus a ~30s in-memory cache, invalidated on the writing instance.
- Restore normal TLS verification for MongoDB.

## Non-Goals
- No caching overhaul of other routes; no removal of `force-dynamic` elsewhere.
- No change to mock-interview internals.
- No env-var opt-in for relaxed TLS.
- No visible UX change other than speed (one admin-page copy note about flag propagation delay is allowed).
- Not changing admin authorization: admin pages and actions still check server-side.

## Acceptance Criteria
- [ ] Signed-in home loads topics, subjects, tasks, shared topics, interview trend, job-ready state and readiness via one server action call (`getHomeDashboard`) instead of one call per source.
- [ ] `getHomeDashboard` runs its loaders concurrently (`Promise.allSettled`); a loader that rejects yields an error result for that section only, and other sections still return data.
- [ ] Sources whose flag is off are not requested (the server does not run those loaders) and report status `idle`.
- [ ] Readiness is only computed server-side when job-ready generation status is `done` and the readiness flag is on; otherwise it is `idle`.
- [ ] Each home section still shows loading, ready or error states, and its Retry/reload re-fetches only that section.
- [ ] `getHomeDashboard` returns empty/disabled results when signed out, and every other existing action still exists and works for other callers.
- [ ] `WhatsNew` is mounted once in `Navigation`, and `getWhatsNew` is called once per page load on both desktop and mobile layouts.
- [ ] `Navigation` no longer calls `isCurrentUserAdmin` on mount; the Admin link still appears for admins when the profile menu or mobile menu is opened. Admin pages and actions still check server-side.
- [ ] `getFeatureFlags()` read path uses `findOne` and only upserts (seeds) when the document is missing; it does not write on every read.
- [ ] Flag reads are cached in memory for ~30s; a second read within the TTL does not hit MongoDB.
- [ ] `setFeatureFlagValue` and `resetFeatureFlagValue` invalidate the cache so the writing instance sees the change immediately.
- [ ] On a DB error, `getFeatureFlags` returns the last cached value, else the static defaults (as today).
- [ ] FEATURE_FLAGS.md and the admin flags page note that other server instances may take up to 30s to reflect a change.
- [ ] `lib/mongodb.ts` no longer sets `tlsAllowInvalidCertificates` or `tlsAllowInvalidHostnames`.
- [ ] `PRODUCTION_CHECKLIST.md` has a line to verify the app connects to Atlas after deploy.
- [ ] `SKILL.md` pitfall about `tlsAllowInvalidCertificates` is updated to match.
- [ ] All existing tests pass with mocks updated only where the data source moved; `npx tsc --noEmit` and `npm run build` pass.

## Background
- `app/components/home/useHomeData.ts` runs one `useSource` effect per source, each calling a separate server action. Readiness is fetched only after `jobReady.data.generation?.status === "done"`.
- `app/components/Navigation.tsx` calls `isCurrentUserAdmin()` in an effect on authentication, and renders `<WhatsNew />` in both the `hidden md:flex` desktop cluster and the `md:hidden` mobile cluster; `WhatsNew` calls `getWhatsNew` in its mount effect. `isAdmin` is used only inside the profile dropdown and the mobile menu.
- `lib/featureFlagOverrides.ts` `getFeatureFlags()` uses `findOneAndUpdate` with `$setOnInsert` + `upsert` on every call; `app/layout.tsx` calls it through `getAllFeatureFlags` on every request.
- `getTodayPractice` (used by `DailyPracticeCard`) may write (assigns the day's question on first call) and `DailyPracticeCard` hides itself when it returns null.
