# Signoff: home-ui-remove-blog

Generated: 2026-11-28T09:00:09Z
Branch: feature/home-ui-remove-blog

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1. Tasks complete | PASS | All tasks ticked |
| 2. Spec conformance | PASS | Blog routes, API, actions, flags, nav link removed; files match design.md |
| 3. Acceptance criteria | PASS | See below |
| 4. Safety & hygiene | PASS | No new actions/routes, no secrets, no console.log, no skipped tests |
| 5. Jest | PASS | 15 suites, 92 tests |
| 6. tsc + build | PASS | Both exit 0; no blog routes in build output |

## Acceptance Criteria
- [x] Home page has no blog section/imports/state — `app/page.tsx`; test `app/__tests__/home-page.test.tsx`
- [x] /blog and /api/blog routes removed — directories deleted; `app/__tests__/blog-removed.test.ts`
- [x] No Blog nav link — `app/components/Navigation.tsx`; `app/components/__tests__/Navigation.test.tsx`
- [x] Blog actions/types removed — `app/actions.ts`; `blog-removed.test.ts`
- [x] Blog flags/env removed — `lib/featureFlags.ts`; `lib/__tests__/featureFlags.test.ts`
- [x] No blog references in repo — grep clean (only tsbuildinfo, gitignored, and new tests)
- [x] Feature cards own accent colours — `app/page.tsx:170-244`
- [x] Guest CTA to /login — `app/page.tsx:655-661`
- [x] Topic cards keyboard accessible — `app/page.tsx:109-119`
- [x] Skeleton + empty state — `app/page.tsx:481-515`
- [x] Connection badge role=status — `app/page.tsx:273-283`
- [x] tsc, Jest, build pass

## Known issues
- Visual polish (spacing, focus-ring look, motion-reduce) is not unit-tested; recorded as a gap in test.md.
- Existing blogs/blogComments MongoDB data left in place by design.
- Operators should delete NEXT_PUBLIC_FF_BLOG and NEXT_PUBLIC_FF_NAV_BLOG from hosting env if set.
