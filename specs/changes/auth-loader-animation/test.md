# Test Plan: auth-loader-animation

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | No spinner | `queryByTestId("auth-loader-spinner")` is null; no element has class token `animate-spin` or `animate-pulse` | app/components/__tests__/AuthLoader.test.tsx | none |
| 2 | 96px tile from brand constants | svg has width/height 96 and `viewBox="0 0 64 64"`; bowl `d` equals `BOWL_PATH`; glyph group transform uses `GLYPH_SCALE`; pen rects match `LOGO_GEOMETRY.detailed` | app/components/__tests__/Logo.test.tsx | none |
| 3 | Bowl draw animation hooks | with `animated`, bowl path has class `logo-anim-bowl`; `styles/globals.css` text defines `logo-draw` keyframes with 60 / 0 / -60 offsets, `stroke-dasharray: 60`, `2.4s ease-in-out infinite` | Logo.test.tsx (+ globals.css read via `fs`) | `fs` read only |
| 4 | Pen animation hooks | with `animated`, a `g.logo-anim-pen` contains the body rect, cap rect (`#C4B5FD`) and nib path; css defines `logo-pen` with `translate(-14px,10px) rotate(-8deg)` and `transform-origin: 40px 40px` | Logo.test.tsx | `fs` |
| 5 | Copy and a11y | status region has `aria-live="polite"`; its text content includes "Checking your session…" (sr-only) and "Getting your notes ready…"; the visible `<p>` has `aria-hidden="true"`; custom `label` replaces only the sr-only text; `getByRole("img", {name:"denotes"})` still found | AuthLoader.test.tsx | none |
| 6 | Reduced motion | in `styles/globals.css`, the `.logo-anim-bowl` and `.logo-anim-pen` rules appear only inside an `@media (prefers-reduced-motion: no-preference)` block (parse: no `animation:` declaration outside such a block); rendered classes carry no always-on Tailwind `animate-*` token | AuthLoader.test.tsx | `fs` read of globals.css |
| 7 | Keyframes location, no libs, no inline style | rendered output contains no `<style>` element; `package.json` gains no animation dependency (reviewer check) | AuthLoader.test.tsx (no `<style>`) | none |
| 8 | Mono render | gradient rect has `mono:hidden`; solid rect has `hidden` and `mono:block` and `fill="#000000"`; `container.innerHTML` has no `rounded-full` / `bg-gradient`; no `<nav>` | AuthLoader.test.tsx | none |
| 9 | Static Logo unchanged | default `<Logo size={64}/>` has no `logo-anim-*` class and no pen wrapper `<g>`; existing Logo tests pass unmodified | Logo.test.tsx | none |
| 10 | Call sites unchanged | existing ProtectedRoute test still passes (renders `auth-loader` while loading) | app/components/__tests__/ProtectedRoute.test.tsx | `next-auth/react` (existing mocks) |
| 11 | Animated logo has no tip dot | `animated` at size 96 renders no `<circle>` | Logo.test.tsx | none |
| 12 | tsc / test / build pass | Command results recorded by reviewer | n/a | n/a |

## Notes
- Visual fidelity (motion timing feel, pen glide in sync with the bowl, mono appearance in a real browser, effect of the possibly undefined `mono:` variant) cannot be unit-tested: jsdom does not evaluate CSS animations, media queries or Tailwind output. The reviewer should record these as explicit gaps and rely on the developer's manual check.
- Criterion 12 is verified by running the commands, not by a test file.
