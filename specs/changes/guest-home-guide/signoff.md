# Signoff: guest-home-guide

Generated: 2026-11-29T06:14:29Z
Branch: feature/guest-home-guide

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | The two unticked tasks (build/client-bundle check and the tsc/test/build run) are the reviewer's own gates, and both passed here. |
| 2 Spec conformance | pass | No hallucinated imports. Files match design.md. The aggregateRating removal is a user-approved scope addition made after the spec. |
| 3 Acceptance criteria | pass | See below. |
| 4 Safety and hygiene | pass | No server actions or env changes. No console.log, TODO or leftover debug code. The raw-HTML sink guard still passes. |
| 5 Jest (full) | pass | 131 suites, 1682 tests. |
| 6 tsc and build | pass | tsc --noEmit was clean. npm run build exited 0. jobReadyVerdict.ts and lib/jobReady/config.ts bundle without server-only errors. |

## Acceptance Criteria
- [x] One h1, page-local Main nav, also while loading; solid indigo accent — GuestHome.tsx (h1 and nav), guestFeatures.ts (getGuestHero)
- [x] Nav anchors only for existing sections; hidden below md; Sign in and Get started go to /login — GuestHome.tsx (header nav)
- [x] Hero badge, subcopy, CTAs, role="img" example chart with no interactive children — GuestHome.tsx (hero section), GuestFigures.tsx (JobReadyChartExample)
- [x] 5-step ordered list, gated and renumbered, hidden when fewer than 2 steps — guestFeatures.ts (getGuestSteps), GuestHome.tsx (how-it-works section)
- [x] Step 1 mentions email and not Google — guestFeatures.ts (getGuestSteps)
- [x] Hero variants follow flags — guestFeatures.ts (getGuestHero)
- [x] Gated example figures: role="img", "Example" label, icon plus "Not job ready yet", 7.2 vs 8.0 derived from the constant — GuestFigures.tsx (ExampleFigure), guestExamples.ts
- [x] Also in denotes row gating, aria-hidden icons — guestFeatures.ts (getGuestFeatures), GuestHome.tsx
- [x] Native details/summary FAQ, gated, accurate copy: CV required for interviews, 5 MB from CLIENT_MAX_CV_BYTES, text-only storage sent to an AI service, replace/delete only with cvOnboarding, past-interview copies kept, last 5 average >= 8 from the constants — guestFeatures.ts (getGuestFaq)
- [x] CTA band and footer, min-h-11 on every link — GuestHome.tsx
- [x] Smooth scroll only under prefers-reduced-motion: no-preference, scoped with html:has([data-guest-home]) — styles/globals.css (end of file), guestScroll.test.ts
- [x] Decorative icons aria-hidden, heading order, no slate-500, gradient or transparent text — GuestHome.tsx, GuestFigures.tsx (grep clean)
- [x] Empty flags render without throwing — covered in GuestHome.test.tsx
- [x] Dead code removed (showInterviewHeroLine, the topics and interviews ids, old grid) — grep clean
- [x] aggregateRating removed; rest of the JSON-LD unchanged; "<" escape and single sink line intact — app/layout.tsx diff (-5 lines), app/__tests__/layout-jsonld.test.tsx
- [x] Signed-in home untouched (app/page.tsx and signed-in components not in the diff); tsc, Jest and build pass

## Scope note
The proposal's Non-Goal ("no change to app/layout.tsx JSON-LD") and the design side note are stale. The user decided after the spec to remove the unsubstantiated aggregateRating. That is a documented, approved scope addition. The change is limited to the 5-line removal.

## Mockup judgement
Structure matches the mockups: nav with anchors, hero with example chart, 5-step list, What you'll see, Also in denotes, FAQ, CTA and footer. The deviations are acceptable:
- Solid green-400/amber-400 badges with an icon plus text replace the design's emerald/amber-950. This is safe for contrast and does not rely on colour alone.
- The variant headings ("Get started in N steps", "Ready to get started?") are honest fallbacks when the job-ready flags are off.

## Existing-test edits
- home-page.test.tsx guest block: only the listed selectors changed (h1 per variant, the feature-icon count, and the get-started link count loosened to >= 4 and extended with min-h-11 and step CTA checks).
- The signed-in block is untouched. Adding the jobReady flags to allFlagsOn() makes SignedInHome show JobReadyCard (it reads cvOnboarding). The signed-in assertions are unchanged and still pass.
- No tests were skipped or deleted.

## Known issues
- Non-blocking copy nit: the job-ready hero subcopy says "read the feedback on each topic" (guestFeatures.ts, getGuestHero), while the steps and examples say "your CV topics". It is gated on the feedback flag. Consider "on your CV topics" later.
- Visual fidelity, real smooth scroll and the 390px layout are not unit-testable (see the test.md gaps).
