# Test Plan: report-card-flag-source

Mock `@/lib/mongodb` and `@/lib/featureFlagOverrides` (`getFeatureFlags`); never touch a real database. Set env before `jest.resetModules()` where env defaults matter.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Admin Off blocks everything | DB reportCard false, env on: both gates false; page calls `notFound`, metadata is generic noindex, image is 404, PDF page 404s, each action refuses; card store not called | lib/reportCard/__tests__/enabled.test.ts, app/u/[slug]/__tests__/page.test.tsx, app/u/[slug]/__tests__/opengraph-image.test.tsx, app/reports/__tests__/pages.test.tsx, app/__tests__/report-card-actions.test.ts | featureFlagOverrides, reportCard/store, rateLimit, auth, mongodb |
| 2 | Admin On wins over env interview unset | DB all true, `NEXT_PUBLIC_FF_INTERVIEW` unset: both gates true | lib/reportCard/__tests__/enabled.test.ts | featureFlagOverrides |
| 3 | A dependency Off | Each of the three dependencies false in turn: full gate false, public gate true | lib/reportCard/__tests__/enabled.test.ts | featureFlagOverrides |
| 4 | DB read fails | `getFeatureFlags` rejects: gates equal the env-derived values, no throw (env interview set and unset; report card env "false") | lib/reportCard/__tests__/enabled.test.ts | featureFlagOverrides |
| 5 | UI matches server | Existing JobReadyCard, landing and DownloadDataSection tests still pass | app/components/home/__tests__/JobReadyCard.test.tsx, app/profile/__tests__/DownloadDataSection.test.tsx | FeatureFlagsProvider, actions |
| 6 | Docs | `FEATURE_FLAGS.md` entry mentions the admin value and `/u/*` | app/__tests__/report-card-docs.test.ts | none |

## Notes
- That production's stored flag values are as intended cannot be tested; it is the owner check in `proposal.md`.
- The 30 second cache is covered by the existing `featureFlagOverrides` behaviour and is not retested.
