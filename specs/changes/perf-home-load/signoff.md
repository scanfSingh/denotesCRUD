# Signoff: perf-home-load

Generated: 2026-12-14T06:53:58Z
Branch: feature/perf-home-load

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | all 16 ticked |
| 2 Spec conformance | pass | WhatsNew uses the design's fallback (shared in-flight promise, 2 DOM instances) |
| 3 Acceptance criteria | pass | see below; measured latency is an explicit untestable gap per test.md |
| 4 Safety and hygiene | pass | no new env vars, no secrets, no console.log |
| 5 Jest | pass | 287 suites, 2908 tests |
| 6 tsc and build | pass | both exit 0 |

## Acceptance Criteria
- [x] One getHomeDashboard call replaces per-source calls: app/home-actions.ts:24, app/components/home/useHomeData.ts (single effect); tests useHomeData.test.ts
- [x] Parallel + per-section isolation: app/home-actions.ts:11-15 (allSettled per section), :30-36 (Promise.all); app/__tests__/home-actions.test.ts
- [x] Flag-off sources idle and not run: app/home-actions.ts:10
- [x] Readiness only when jobReady is "done" and flag on: app/home-actions.ts:44-55 (getReadinessSummary also checks its flag)
- [x] Per-section reload: useHomeData.ts reload per section
- [x] Signed-out returns empty/disabled: each loader calls getCurrentUserId() itself (app/actions.ts getTopics etc., job-ready-actions.ts:38-41,148-151); home-actions.ts has only async exports
- [x] WhatsNew shared single fetch: app/components/WhatsNew.tsx:12-21 (promise cleared in finally); Navigation.test.tsx
- [x] Admin check deferred to first menu open: app/components/Navigation.tsx:30-39; admin pages/actions untouched
- [x] findOne + seed only when missing: lib/featureFlagOverrides.ts:57-64
- [x] 30s cache: lib/featureFlagOverrides.ts:41,56
- [x] Invalidation on set/reset (reset delegates to set): lib/featureFlagOverrides.ts:83,88-89
- [x] DB error returns last known, else rethrow so getAllFeatureFlags falls back to static defaults: lib/featureFlagOverrides.ts:68-71, app/feature-flags-actions.ts:110-118
- [x] 30s note: FEATURE_FLAGS.md, app/admin/components/FlagsClient.tsx:91
- [x] TLS options removed: lib/mongodb.ts:3-5; test lib/__tests__/mongodb.options.test.ts
- [x] Checklist line: PRODUCTION_CHECKLIST.md; test productionChecklist.test.ts
- [x] SKILL.md pitfall updated
- [x] Existing tests pass; mocks moved without weakening (readiness gating is now asserted in home-actions.test.ts and by request flags)

## Known issues
- Measured latency not verified (cannot be unit tested).
- Strict-TLS connection to Atlas needs a manual post-deploy check (checklist line); rollback is reverting the commit.
- Minor, non-blocking: the lazy admin check in Navigation is not re-run if the user changes without a full page reload (signOut uses a redirect, so this is unlikely). The Admin link is UI only; admin pages still enforce server-side.
