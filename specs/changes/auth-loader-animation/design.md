# Design: auth-loader-animation

## Approach
Add an optional `animated` prop to the existing `Logo` component rather than a new `AnimatedLogo`. Justification: the markup (tile, gradient, mono rects, glyph group, bowl, pen shapes) is identical to the mockup's static frame; a second component would copy ~40 lines of the same JSX and drift from `lib/brand/logo.ts` consumers and the existing `Logo` tests. With the prop, geometry, colours and the mono classes stay in one place, and the only delta is two class hooks. When `animated` is false/undefined the output is byte-identical to today.

When `animated` is true, `Logo`: (a) adds class `logo-anim-bowl` to the bowl `<path>`; (b) wraps the pen shapes (body rect, cap rect, nib path) in `<g className="logo-anim-pen">`; (c) never draws the tip dot (the mockup has none and a dot would otherwise appear at size 96). The animation lives entirely in CSS keyframes in `styles/globals.css`, ported from the mockup (`draw` and `penmove`, 2.4s ease-in-out infinite, `stroke-dasharray: 60`, pen `transform-origin: 40px 40px`). The animation rules are placed only inside `@media (prefers-reduced-motion: no-preference)`, so the default (and reduced-motion) rendering is the complete static logo: bowl undashed and fully drawn, pen at rest. This is safer than opting out, because browsers without the media feature or with JS/CSS quirks fall back to the static mark.

`AuthLoader` drops the pulse wrapper and spinner, renders `<Logo size={96} animated />`, keeps `role="status"` / `aria-live="polite"` / `data-testid="auth-loader"`, adds `<span className="sr-only">{label}</span>` (default "Checking your session…") and a visible `<p aria-hidden="true">Getting your notes ready…</p>`. The `Logo` keeps its `role="img" aria-label="denotes"` (existing behaviour and test).

Decisions made without the owner:
- Tile size 96 maps to the "detailed" variant via `variantForSize`; geometry comes from `LOGO_GEOMETRY.detailed`.
- Visible copy is a constant in `AuthLoader`; the `label` prop continues to drive the screen-reader text only.
- Pen rotates about (40, 40) in glyph user units, as in the mockup. CSS `translate(-14px,10px)` is in SVG user units (the mockup's values, applied inside the scaled group).
- Mono: use exactly the existing `Logo` pattern (`mono:hidden` gradient rect, `hidden mono:block` solid rect with `LOGO_COLORS.mono`). Because the `mono:` variant appears not to be defined in `styles/globals.css` (pre-existing), the developer must verify in the browser with the mono theme. If the gradient tile still shows, add narrowly scoped rules in `styles/globals.css` (`.mono .logo-tile-gradient { display: none }`, `.mono .logo-tile-solid { display: block }`) with matching class hooks on the two rects in `Logo`, instead of defining a global `mono` variant (which would change every existing `mono:` class in the app). Record the outcome in tasks.md notes.
- The mockup is copied to `specs/changes/auth-loader-animation/mockups/index.html`. Its Google Fonts link is not carried over.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| app/components/Logo.tsx | modify | Optional `animated` prop: bowl class hook, pen wrapper `<g>`, no dot when animated |
| app/components/AuthLoader.tsx | modify | Remove spinner and pulse wrapper; `<Logo size={96} animated />`; sr-only label; visible copy |
| styles/globals.css | modify | `@keyframes` + `.logo-anim-bowl` / `.logo-anim-pen` rules inside `prefers-reduced-motion: no-preference` |
| app/components/__tests__/AuthLoader.test.tsx | modify | New structure, reduced-motion and mono tests |
| app/components/__tests__/Logo.test.tsx | modify | Cover `animated` prop and unchanged default output |
| lib/brand/logo.ts | none | Constants reused as is (optionally export `PEN_ORIGIN` only if the developer prefers; not required) |

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| None | n/a | n/a | n/a |

## UI
- `Logo` stays a Server-Component-compatible module (no hooks beyond the existing `useId`); `animated` only adds class names. `AuthLoader` is rendered from client pages already; no new `"use client"` needed.
- Layout unchanged: full-screen centred column on `bg-slate-950 text-slate-300`, gap-4 to 6; logo 96px, text `text-sm`.
- No `rounded-full`, `bg-gradient-*` utilities or `<nav>` (the `.mono` theme rewrites them); the gradient is the SVG `linearGradient` as in `Logo`.
- CSS sketch (in `styles/globals.css`):
  - `@media (prefers-reduced-motion: no-preference) { .logo-anim-bowl { stroke-dasharray: 60; stroke-dashoffset: 60; animation: logo-draw 2.4s ease-in-out infinite; } .logo-anim-pen { transform-origin: 40px 40px; animation: logo-pen 2.4s ease-in-out infinite; } }`
  - `@keyframes logo-draw { 0% { stroke-dashoffset: 60 } 55%, 80% { stroke-dashoffset: 0 } 100% { stroke-dashoffset: -60 } }`
  - `@keyframes logo-pen { 0% { transform: translate(-14px,10px) rotate(-8deg) } 55% { transform: translate(0,0) rotate(0) } 80% { transform: translate(0,0) } 100% { transform: translate(-14px,10px) rotate(-8deg) } }`
  - Keyframe definitions may sit outside the media query; the rules that apply them must not.

## Feature Flag / Env
None. This replaces an existing loading indicator; no flag and no new env vars. CSP needs no change.
