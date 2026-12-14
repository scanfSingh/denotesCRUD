# Test Plan: perf-home-load

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | One call loads all home sources | `useHomeData` calls `getHomeDashboard` once and none of the per-source actions on mount; each source becomes `ready` with its data | `app/components/home/__tests__/useHomeData.test.ts` | `@/app/home-actions` |
| 2 | Loaders run concurrently | with loaders that block on a deferred promise, all are invoked before any resolves | `app/__tests__/home-actions.test.ts` | `@/app/actions`, `@/app/interview-progress-actions`, `@/app/job-ready-actions` |
| 3 | Failure isolation | one loader rejecting gives `error` for that section while others are `ready` | `app/__tests__/home-actions.test.ts` | same |
| 4 | Flag-off sources not requested | disabled sources are `idle` and their loader is never called; hook shows `idle` | `app/__tests__/home-actions.test.ts`, `useHomeData.test.ts` | same |
| 5 | Readiness gating | readiness loader called only when flag on and job-ready is `done`; `idle` otherwise (update existing `useHomeData.readiness.test.ts`) | `app/__tests__/home-actions.test.ts`, `useHomeData.readiness.test.ts` | same |
| 6 | Per-section reload | `reload()` on one source re-fetches only that section and moves loading -> ready/error | `useHomeData.test.ts` | `@/app/home-actions`, `@/app/actions` |
| 7 | Signed-out / other actions intact | signed-out aggregate returns empty/disabled; existing action exports still present | `app/__tests__/home-actions.test.ts` | loaders mocked |
| 8 | "use server" exports are async only | every export of `app/home-actions.ts` is an async function | `app/__tests__/home-actions.test.ts` | none |
| 9 | WhatsNew fetched once | rendering `Navigation` signed in with announcements on calls `getWhatsNew` once and renders one bell | `app/components/__tests__/Navigation.test.tsx` | `@/app/announcements-actions` |
| 10 | Admin check deferred | `isCurrentUserAdmin` not called on mount; called after opening the profile/mobile menu; Admin link shown only when true | `app/components/__tests__/Navigation.test.tsx` | `@/app/actions` |
| 11 | Flag read uses findOne, seeds only when missing | existing doc: `findOne` used, no upsert/update; missing doc: one seed upsert | `lib/__tests__/featureFlagOverrides.cache.test.ts` | `@/lib/mongodb` |
| 12 | Cache TTL | second read within 30s does not hit Mongo; read after 30s (fake timers) does | same | `@/lib/mongodb`, jest fake timers |
| 13 | Invalidation on write | after `setFeatureFlagValue`/`resetFeatureFlagValue` the next read hits Mongo and sees the new value | same | `@/lib/mongodb` |
| 14 | DB error fallback | on DB error returns last cached value; with no cache `getAllFeatureFlags` returns static defaults | same, plus `app/__tests__/rag-flag-actions.admin.test.ts` | `@/lib/mongodb` |
| 15 | Propagation copy | admin flags page/FEATURE_FLAGS.md mention the 30s delay | `lib/__tests__/featureFlagOverrides.cache.test.ts` (doc string check) or FlagsClient test | none |
| 16 | TLS checks not disabled | importing `lib/mongodb` and touching the client constructs `MongoClient` with options lacking `tlsAllowInvalidCertificates` / `tlsAllowInvalidHostnames` | `lib/__tests__/mongodb.options.test.ts` | `mongodb` (mock `MongoClient`), `MONGODB_URI` set |
| 17 | Checklist line | `PRODUCTION_CHECKLIST.md` mentions verifying Atlas connection (extend `productionChecklist.test.ts`) | `lib/__tests__/productionChecklist.test.ts` | none |
| 18 | Existing suites, tsc and build pass | full `npm test`, `npx tsc --noEmit`, `npm run build` | reviewer gate | none |

## Notes
- Real speed-up (waterfall removal, fewer round trips, no per-request write) cannot be unit-tested; tests assert call counts and concurrency instead. The reviewer records "measured latency" as an explicit gap.
- Verifying Atlas connects with strict TLS needs a deployed environment (manual, via the checklist line); unit test only covers the options object.
- Update, do not weaken, assertions in the existing tests whose mocks move (`useHomeData.readiness.test.ts`, `SignedInHome.jobready.test.tsx`, Navigation tests, `home-page.test.tsx`).
- Use `getByRole` over `getByTestId` over `getByText` for component tests.
