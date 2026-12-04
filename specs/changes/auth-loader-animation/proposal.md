# Proposal: auth-loader-animation

## Problem Statement
While next-auth reports session status "loading", the home page, the login page and `ProtectedRoute` render `AuthLoader`: a pulsing logo plus a generic spinner and the text "Checking your session…". The spinner is brand-neutral and says nothing about the product. The owner picked "Option A: the pen writes the logo" (see `mockups/index.html`, the visual source of truth) so the wait reinforces the "note it down" mark.

## Goals
- Replace the spinner with a 96px logo tile in which the "d" bowl is drawn on, held, then drawn off in a 2.4s ease-in-out loop while the pen glides in sync.
- Show the visible copy "Getting your notes ready…".
- Keep geometry and colours single-sourced from `lib/brand/logo.ts`.
- Keep accessible status semantics (`role="status"`, `aria-live`, screen-reader label "Checking your session…").
- Show a complete static logo under `prefers-reduced-motion: reduce`.
- Keep the mono theme rendering correct (no gradient tile, solid mono tile).

## Non-Goals
- Changing when the loader is shown, session logic, or the three call sites.
- Animating the logo anywhere else (navigation, favicon, home page).
- Adding animation libraries, inline `<style>` blocks, external assets or fonts (the mockup's Google Font link is mockup-only and is not shipped).
- Options B and C from the mockup.
- Redefining the Tailwind `mono:` variant app-wide (see Background).

## Acceptance Criteria
- [ ] `AuthLoader` no longer renders the spinner SVG (`data-testid="auth-loader-spinner"` is gone) and no `animate-spin` / `animate-pulse` classes remain.
- [ ] The loader shows a 96x96 logo tile built from `lib/brand/logo.ts` constants (viewBox, tile radius, `GLYPH_SCALE`, colours, `BOWL_PATH`, detailed-variant pen geometry), with no duplicated geometry literals in the new code.
- [ ] The bowl path has `stroke-dasharray: 60` and animates `stroke-dashoffset` over 2.4s, ease-in-out, infinite: draws on, holds, draws off (keyframes match the mockup: 60 to 0 at 55%, hold to 80%, then -60).
- [ ] The pen group (body, cap, nib) animates from `translate(-14px,10px) rotate(-8deg)` to rest (55%), holds to 80%, and returns, in the same 2.4s loop, rotating about the 40px,40px point in glyph space as in the mockup.
- [ ] The visible text under the logo reads "Getting your notes ready…"; the screen-reader label "Checking your session…" is still exposed inside the `role="status"` / `aria-live="polite"` container, and the visible text is not read twice (aria-hidden).
- [ ] The animation is declared only inside `@media (prefers-reduced-motion: no-preference)`; with reduced motion the logo renders with the bowl fully drawn (no dash offset) and the pen at rest, with no animation.
- [ ] Keyframes live in `styles/globals.css`; no JS animation library, no inline `<style>`, no external asset is added.
- [ ] The gradient tile carries `mono:hidden` and the solid tile `hidden mono:block` with fill `LOGO_COLORS.mono`, exactly as the existing `Logo`; the loader markup contains no `rounded-full`, `bg-gradient` or `<nav>`.
- [ ] The static `Logo` (navigation, etc.) renders exactly as before when `animated` is not set.
- [ ] `app/page.tsx`, `app/login/page.tsx` and `ProtectedRoute` still render `AuthLoader` unchanged.
- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` pass.

## Background
- `app/components/AuthLoader.tsx` renders `<Logo size={48}/>` in a `motion-safe:animate-pulse` wrapper, an inline spinner SVG, and `<p>{label}</p>` (default label "Checking your session…"). Used by `app/page.tsx` (line 15), `app/login/page.tsx` (line 494) and `app/components/ProtectedRoute.tsx` (line 23).
- `app/components/Logo.tsx` builds the mark from `lib/brand/logo.ts`: gradient tile `mono:hidden`, solid tile `hidden mono:block`, glyph group scaled by `GLYPH_SCALE`. For size >= 64 it also draws a tip dot, which the mockup does not have.
- The mono theme is a `.mono` class on the root with global rewrites in `styles/globals.css` (`.mono .rounded-full`, `.mono nav`, gradient utilities).
- Finding: components use a Tailwind `mono:` variant (`Logo`, `ThemeToggle`, `Navigation`), but `styles/globals.css` has no `@custom-variant mono` and `tailwind.config.ts` is not loaded via `@config` under Tailwind v4, so those classes may generate no CSS. This is pre-existing; this change must not depend on it silently (see design.md, "Mono").
- `next.config.js` sets an enforcing CSP with `style-src 'self' 'unsafe-inline'`; inline SVG and stylesheet animations are allowed.
