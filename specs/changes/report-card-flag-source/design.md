# Design: report-card-flag-source

## Approach
Keep `lib/reportCard/enabled.ts` as the only report card gate and make it resolve from the database with `resolvedFlags()` (`lib/export/enabled.ts`), which already returns the DB flags and falls back to the env defaults on error. This follows the `lib/interview/roundsFlag.ts` and reports-gate precedent. Admin flags are chosen over env because the codebase documents them as the runtime source of truth, the UI already uses them, and the owner can change them without a redeploy.

Two exports:

- `isReportCardEnabled(): Promise<boolean>` - reportCard, interview.enabled, progressTracking and jobReadyVerdict (same set as today).
- `isPublicReportCardEnabled(): Promise<boolean>` - reportCard only, for `/u/*` (same set as today).

The UI gates already read the DB flags and need no code change.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/reportCard/enabled.ts | modify | Both async functions on `resolvedFlags()` |
| app/report-card-actions.ts | modify | `await isReportCardEnabled()` in all three actions |
| app/reports/report-card/page.tsx | modify | `await isReportCardEnabled()` |
| app/u/[slug]/page.tsx | modify | `await isPublicReportCardEnabled()` in `generateMetadata` and the page; drop the `featureFlags` import |
| app/u/[slug]/opengraph-image.tsx | modify | Same |
| FEATURE_FLAGS.md | modify | Update the `NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD` entry |
| lib/reportCard/__tests__/enabled.test.ts | modify | Async, DB-driven |
| app/__tests__/report-card-actions.test.ts | modify | Async gate mock |
| app/u/[slug]/__tests__/page.test.tsx | modify | Mock `@/lib/featureFlagOverrides`; they currently mock only the static flags |
| app/u/[slug]/__tests__/opengraph-image.test.tsx | modify | Same |
| app/reports/__tests__/pages.test.tsx | modify | Gate mock resolves a promise |

## Data Model
None. Reads the existing `settings` document `_id: "featureFlags"`.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getMyReportCardState` | yes (unchanged) | none | unchanged |
| `shareReportCard` | yes (unchanged) | `ShareInput` | unchanged |
| `stopSharingReportCard` | yes (unchanged) | none | unchanged |
| `/reports/report-card` | yes (unchanged) | none | page or 404 |
| `/u/[slug]`, `/u/[slug]/opengraph-image` | public (unchanged) | slug | page/image or 404 |

## UI
No component changes.

## Feature Flag / Env
None added.

## Notes and risks
- `/u/*` now reads the flags before rate limiting. The 30 second in-memory cache makes this negligible. An admin toggle can take up to 30 seconds to reach other server instances.
- DB unreachable with no cached value: env defaults apply, which is today's behaviour.
- While the feature is off, `stopSharingReportCard` refuses (as today), and cards are hidden rather than deleted; turning the flag back on restores them.
