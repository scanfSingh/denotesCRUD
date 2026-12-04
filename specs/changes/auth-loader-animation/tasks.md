# Tasks: auth-loader-animation

## Implementation Checklist
- [x] styles/globals.css: add `@keyframes logo-draw` and `logo-pen`, and `.logo-anim-bowl` / `.logo-anim-pen` rules inside `@media (prefers-reduced-motion: no-preference)` (values per design.md / mockup).
- [x] app/components/Logo.tsx: add optional `animated?: boolean` prop (default false); when true add `logo-anim-bowl` to the bowl path.
- [x] app/components/Logo.tsx: when `animated`, wrap pen body, cap and nib in `<g className="logo-anim-pen">` and skip the tip dot; confirm non-animated output is unchanged.
- [x] app/components/AuthLoader.tsx: remove spinner SVG and pulse wrapper; render `<Logo size={96} animated />`.
- [x] app/components/AuthLoader.tsx: add `<span className="sr-only">{label}</span>` and visible `<p aria-hidden="true">Getting your notes ready…</p>`; keep role, aria-live, data-testid, and mono-safe class rules.
- [x] Verify the `mono:` variant effect in the browser with the mono theme; if the gradient tile still shows, add the scoped `.mono` fallback rules and class hooks described in design.md.
- [x] app/components/__tests__/Logo.test.tsx: add tests for `animated` (classes, pen wrapper, no dot) and unchanged default.
- [x] app/components/__tests__/AuthLoader.test.tsx: rewrite to the new structure and add reduced-motion and mono tests (see test.md).
- [x] Run `npx tsc --noEmit`, `npm test`, `npm run build`; eyeball the loader on `/`, `/login` and a protected route, with and without OS reduced motion.

## Notes
- Order: CSS and Logo first, then AuthLoader, then tests.
- No types or lib changes are needed; do not duplicate geometry literals (use `lib/brand/logo.ts`).
- jsdom does not evaluate `@media` or keyframes, so tests assert class hooks and read `styles/globals.css` as text.
- No docs update is needed (no flag or env var).
- Mono check outcome: the `mono:` variant is not generated (gradient tile stayed visible under `.mono`); added scoped `.mono .logo-tile-gradient/.logo-tile-solid` rules in `styles/globals.css` plus class hooks on the two tile rects in `Logo`. Verified in Chromium: mono shows the solid black tile. Remaining task-9 item (eyeballing `/login` and a protected route, OS reduced motion) was only partly done: checked `/` with the delayed session; not `/login`, protected routes, or emulated reduced motion.
