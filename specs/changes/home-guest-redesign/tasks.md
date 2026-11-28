# Tasks: home-guest-redesign

## Implementation Checklist
- [x] Create `app/components/home/guestFeatures.ts`: `getGuestFeatures(flags)` returning gated cards with the reviewed copy (design.md table) and `showInterviewHeroLine(flags)` helper.
- [x] Create `app/components/home/guestFeatures.test.ts` equivalent at `app/components/home/__tests__/guestFeatures.test.ts` (gating + copy variants).
- [x] Create `app/components/home/GuestHome.tsx` nav section (page-local nav, `Logo` + wordmark, Sign in, Get started, both `/login`, `min-h-11`).
- [x] Add the hero (h1, subcopy with flag-conditional sentence, two CTAs) to `GuestHome.tsx`; solid indigo, no gradients.
- [x] Add the labelled preview figure (`role="img"`, sample content, sidebar hidden under `sm`) to `GuestHome.tsx`.
- [x] Add the features section (h2, `ul` of h3 cards, `aria-hidden` icons, 1/2/3 column grid) to `GuestHome.tsx`.
- [x] Add the CTA band and footer (small logo, Sign in / Get started, `nav aria-label="Footer"`) to `GuestHome.tsx`.
- [x] Modify `app/page.tsx`: render `<GuestHome />` when not authenticated; keep authenticated shell and signed-in-only footer links; delete `features` array, guest hero/features/CTA, DB-status state/effect and `testDatabaseConnection` import, unused imports, every `text-slate-500`.
- [x] Grep that `testDatabaseConnection` has no other importer; leave the action in place either way.
- [x] Rewrite the "Home page (guest)" block in `app/__tests__/home-page.test.tsx` (see test.md); leave the signed-in block untouched.
- [x] Create `app/components/home/__tests__/GuestHome.test.tsx`.
- [x] Grep `app/page.tsx` and `GuestHome.tsx` for `text-slate-500`, `bg-gradient`, `bg-clip-text`, `text-transparent`, "assistant": none.
- [ ] Run `npx tsc --noEmit`, `npm test`, `npm run build` (reviewer gate; scoped tsc + jest run by developer).

## Notes
- Order: guestFeatures (pure) -> GuestHome -> page.tsx -> tests.
- Do not touch `app/layout.tsx` (metadata/SEO), `app/login`, `RagChatWidget`, or signed-in components.
- Guest = `status !== "authenticated"` (includes `loading`) to keep SEO/SSR content; do not gate the guest page on `status === "unauthenticated"`.
- `.mono` turns gradient stops black: no `bg-gradient-*`, `bg-clip-text` or `text-transparent` in the guest page.
- Mockup deviation list for the reviewer: gradient h1 accent -> solid indigo-300; gradient primary buttons -> solid indigo-600; gradient logo tile -> `Logo` component; copy changes per design table; no theme toggle in guest nav; "Demo" link and DB pill removed.
- Mockup assets: `support.js` referenced by the mockup is not copied (same as the existing mockups folder); open the HTML only as a visual reference.
