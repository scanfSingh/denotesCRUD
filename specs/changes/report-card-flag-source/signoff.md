# Signoff: report-card-flag-source

Generated: 2026-12-29T14:19:31Z
Branch: fix/report-card-flag-source (HEAD 7783585, base origin/main dd3fa0d)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All ticked |
| 2 Spec conformance | pass | Every server gate in the proposal table switched; old synchronous/env report card checks gone; no other feature's gating changed |
| 3 Acceptance criteria | pass | See below; no tests removed or weakened |
| 4 Safety and hygiene | pass | Session checks unchanged; no secrets, logs or new env vars |
| 5 Jest | pass | 354 suites, 4214 tests |
| 6 tsc and build | pass | Both exit 0 |

Extra smoke test (next dev, env Report Card false, database unreachable): /u/abc 404 with noindex and title "Report card | denotes"; opengraph-image 404.

## Acceptance Criteria
- [x] Admin Off blocks every gate, no card read or written: `lib/reportCard/enabled.ts:4`, `app/u/[slug]/page.tsx:15`, `app/u/[slug]/page.tsx:31`, `app/u/[slug]/opengraph-image.tsx:17`, `app/reports/report-card/page.tsx:12`, `app/report-card-actions.ts:45`, `:74`, `:131`
- [x] All four On with env interview unset works: `lib/reportCard/enabled.ts:4-11`
- [x] A dependency Off blocks actions and PDF, not /u/: `lib/reportCard/enabled.ts:15-18`
- [x] Database read failure uses env defaults without throwing: `lib/export/enabled.ts:5-11`
- [x] Profile PDF link, home Share button and landing copy follow admin flags: `app/profile/DownloadDataSection.tsx:22`, `app/components/home/JobReadyCard.tsx:44`, `app/components/mockInterview/landingContent.ts:40`
- [x] Documentation: `FEATURE_FLAGS.md:108`

## Known issues
- Non-blocking wording: the FEATURE_FLAGS.md entry says env defaults apply only if the database cannot be read. A cached last value is used first, and a flag never stored takes the env default (the "How flag values are read" section states the cache rule).
- Pre-existing: with the database down and nothing cached, the failure is not cached, so each gate call retries the database (`lib/featureFlagOverrides.ts:59-78`). With a stale cached value, requests after expiry also retry. Same behaviour as every other resolvedFlags caller.
- Before merge the owner should check the four values on /admin/flags (proposal, decision 1).
