# Tasks: guest-home-guide

## Implementation Checklist
- [x] `guestFeatures.ts`: add an internal `gates(flags)` helper (cv, interviews, scores, verdict, feedback, study, tasks, sharing, friends) with optional chaining so missing groups mean off.
- [x] `guestFeatures.ts`: add `getGuestHero(flags)` returning variant (`job-ready` | `interview` | `study`), badge, h1 line 1, accent line, subcopy and whether a chart/preview figure applies.
- [x] `guestFeatures.ts`: add `getGuestSteps(flags)` (order and copy per design.md; 5 MB from `CLIENT_MAX_CV_BYTES`; threshold and window from the verdict constants; returns `[]` if fewer than 2 steps).
- [x] `guestFeatures.ts`: add `getGuestExamples(flags)` returning the ordered example ids (`cv-topics`, `feedback`, `verdict`) with title and caption.
- [x] `guestFeatures.ts`: add `getGuestFaq(flags)` (three gated items, corrected CV answer, privacy answer per design.md).
- [x] `guestFeatures.ts`: slim `getGuestFeatures` to tasks/share/linked/private with short phrases; remove `showInterviewHeroLine` and the `topics`/`interviews` ids.
- [x] `guestFeatures.test.ts`: rewrite for the above (see test.md).
- [x] `styles/globals.css`: add scoped smooth scroll inside `@media (prefers-reduced-motion: no-preference)` using `html:has([data-guest-home])`.
- [x] `GuestHome.tsx`: nav with logo, hidden-on-phone in-page anchors (rendered only for sections that exist), Sign in, Get started.
- [x] `GuestHome.tsx`: hero (badge, h1 with solid accent line, subcopy, "Get started — it's free", "See how it works" when steps exist).
- [x] `GuestHome.tsx`: `JobReadyChartExample` figure (`role="img"`, example label, sample bars, 8 line, icon + "Job ready" badge) for the hero; keep `Preview` for the study variant.
- [x] `GuestHome.tsx`: "How it works" section: `<ol>` of steps with number badges, stacked on phone, 5-column on `lg`, plus "Start with step 1" link to `/login`.
- [x] `GuestHome.tsx`: "What you'll see" section with three example figures (CV topics, interview feedback, "Not job ready yet" chart with icon + text), each labelled "Example", no interactive children.
- [x] `GuestHome.tsx`: "Also in denotes" compact row from `getGuestFeatures`, `aria-hidden` icons; delete the old features grid section and unused ICONS.
- [x] `GuestHome.tsx`: FAQ section using native `<details>`/`<summary>` (`min-h-11`, focus ring, decorative chevron).
- [x] `GuestHome.tsx`: CTA band (variant copy) and footer; put `data-guest-home` on the wrapper.
- [x] `GuestHome.tsx`: grep that `text-slate-500`, `bg-gradient`, `bg-clip-text`, `text-transparent` are absent and every link has `min-h-11`.
- [x] Rewrite `GuestHome.test.tsx` (see test.md).
- [x] Update the guest block of `app/__tests__/home-page.test.tsx` (selectors listed in design.md); leave the signed-in block untouched.
- [x] `app/layout.tsx`: remove the `aggregateRating` block from `jsonLd` (user decision after spec); keep the rest, the `<` escape and the single sink line; add `app/__tests__/layout-jsonld.test.tsx`.
- [x] Remove dead code: grep for `showInterviewHeroLine`, `GuestFeatureId` members `topics`/`interviews`, unused ICONS and unused imports.
- [ ] Verify `lib/interview/jobReadyVerdict.ts` and `lib/jobReady/config.ts` import nothing server-only into the client bundle (run `npm run build`).
- [ ] Run `npx tsc --noEmit`, `npm test`, `npm run build` (reviewer gate).

## Notes
- Order: guestFeatures (pure) -> tests for it -> CSS -> GuestHome sections -> page tests.
- Do not touch `app/layout.tsx` (metadata, JSON-LD), `app/login`, `lib/auth.ts`, or signed-in components. Do not add `dangerouslySetInnerHTML`; `noRawHtmlSinks.test.ts` must still pass.
- Do not add "Google" to any copy. Do not add a CV claim without its gate.
- Use `<a href="#id">` for in-page links; keep `next/link` for `/` and `/login`.
- Sample numbers in figures must be consistent: hero chart average >= `JOB_READY_THRESHOLD` and the "Not job ready yet" example average 7.2 (gap 0.8) below it; derive the gap from the constant.
- Mockup deviations for the reviewer: gradients to solid colours (as before); FAQ CV answer corrected (interviews need a CV); "or Google" dropped; "Feedback lands on each topic" narrowed to "your CV topics"; step copy gated and renumbered; privacy answer adds the AI-service and past-interview-copy facts.
