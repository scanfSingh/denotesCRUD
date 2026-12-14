# Tasks: perf-home-load

## Implementation Checklist
- [ ] Add `types/homeDashboard.ts` with the request and per-section result types
- [ ] Remove `tlsAllowInvalidCertificates` and `tlsAllowInvalidHostnames` from `lib/mongodb.ts`
- [ ] Rework `getFeatureFlags` in `lib/featureFlagOverrides.ts`: `findOne`, seed-on-missing, 30s cache, last-cached-then-throw on DB error
- [ ] Invalidate the flag cache in `setFeatureFlagValue` (and thereby `resetFeatureFlagValue`)
- [ ] Confirm `getAllFeatureFlags` in `app/feature-flags-actions.ts` still falls back to static defaults
- [ ] Add `app/home-actions.ts` with `getHomeDashboard` (parallel `Promise.allSettled`, readiness gated on job-ready `done`, only async exports)
- [ ] Refactor `app/components/home/useHomeData.ts` to one aggregated call with the same `Source<T>` shape and per-section reload
- [ ] In `Navigation.tsx`, mount `WhatsNew` once (fallback: shared single fetch)
- [ ] In `Navigation.tsx`, defer `isCurrentUserAdmin()` until the profile or mobile menu is first opened
- [ ] Update the comment in `app/layout.tsx` (stays `force-dynamic`, flag read now cached)
- [ ] Add the "up to 30s" copy line to `app/admin/components/FlagsClient.tsx`
- [ ] Update existing test mocks (useHomeData, SignedInHome, Navigation, home-page) for the moved data source
- [ ] Add new tests per test.md
- [ ] Document the cache in `FEATURE_FLAGS.md`
- [ ] Add the Atlas-connection check line to `PRODUCTION_CHECKLIST.md`
- [ ] Update the TLS pitfall line in `.claude/skills/denotes-project/SKILL.md`

## Notes
- Order: types -> mongodb/flags lib -> aggregator action -> hook -> Navigation -> docs.
- Everything exported from `app/home-actions.ts` must be an async function (no exported types/consts there).
- `PRODUCTION_CHECKLIST.md` is checked by `lib/__tests__/productionChecklist.test.ts`: no `mongodb://` strings or `KEY|SECRET|TOKEN|URI = value` text.
- Rollback for TLS: revert the commit; do not add an env opt-in.
- Do not touch mock-interview internals.
