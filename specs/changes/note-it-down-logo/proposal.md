# Proposal: note-it-down-logo

## Problem Statement
The current brand mark is an indigo-to-violet gradient tile with a system-font "d" drawn as SVG `<text>` (`app/icon.svg`, `app/apple-icon.svg`). It renders differently per platform, has no distinctive shape, and the Navigation shows only a text wordmark with no mark. A new logo, "F - Note it down", has been approved (mockup: `mockups/Meaningful.dc.html`): a lowercase "d" whose stem is a pen and whose bowl is an open stroke on a rounded-square tile. It must roll out everywhere the brand appears, as one size-aware asset.

## Goals
- A reusable `Logo` component rendering the mark as inline SVG geometry (no `<text>`), with detailed, compact and micro variants chosen by size, and an optional wordmark.
- Navigation and the landing page use it.
- Browser/OS icons (`icon.svg`, `apple-icon.svg`, `favicon.ico`, manifest PNGs incl. maskable) use the new mark, with PNGs produced by a committed deterministic script.
- The Open Graph image uses the new mark.
- Correct rendering in light, dark and `mono` themes.

## Non-Goals
- Redesigning the wordmark typography or changing the app colour palette.
- Re-skinning the marketing banners `public/banner-*.svg` (they contain `<text>` wordmarks; tracked as a follow-up).
- Fixing the pre-existing dangling `/og-image.png` reference in `app/layout.tsx` (`siteConfig.ogImage`) and `public/manifest.json` screenshots (file does not exist). Noted only.
- A feature flag (see design.md for reasoning).

## Acceptance Criteria
- [ ] `app/components/Logo.tsx` exports `Logo` (mark plus optional wordmark) rendering inline SVG built from `<path>`/`<rect>`/`<circle>` with no `<text>` element.
- [ ] At size >= 33 the mark renders pen body, cap (#C4B5FD), nib and bowl stroke-width 6; the tip dot appears only at size >= 64.
- [ ] At size 21-32 the mark renders compact geometry: no cap, no dot, bowl stroke-width 7, stem width 10 (`M35 38h10l-5 10z` nib).
- [ ] At size <= 20 the mark renders micro geometry: bowl stroke-width 8 and single-shape pen `M35 9h10v29l-5 10-5-10z`.
- [ ] A `variant` prop can force a geometry regardless of size.
- [ ] With no wordmark the SVG has `role="img"` and `aria-label="denotes"`; with the wordmark the SVG is `aria-hidden="true"` and the text "denotes" is the accessible name (no duplicate announcement).
- [ ] Under the `mono` theme the tile is solid black with white glyph (cap white, dot black); in light/dark it is the `#4F46E5 -> #7C3AED` 135deg gradient with corner radius 22% of the tile.
- [ ] Navigation brand link shows the mark (about 32px, compact variant) next to the "denotes" wordmark, and its link name is "denotes".
- [ ] Landing page (`app/page.tsx`) footer brand and hero show the mark.
- [ ] `app/icon.svg` and `app/apple-icon.svg` contain the new geometry and no `<text>`; `apple-icon.svg` is a full-bleed square (no `rx`, no transparent corners); `icon.svg` uses favicon-appropriate (compact) geometry.
- [ ] `public/icon.svg` matches `app/icon.svg`; `app/favicon.ico` and `public/favicon.ico` are regenerated ICOs containing 16, 32 and 48 px images.
- [ ] `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `public/apple-touch-icon.png` (180) exist with correct dimensions; the maskable icon is full-bleed with the glyph inside the central 80% safe zone.
- [ ] `public/manifest.json` lists the PNG icons (any + maskable) and the SVG; `app/layout.tsx` metadata references the apple-touch PNG.
- [ ] `app/opengraph-image.tsx` renders the new mark (not the text-only logo) beside the "denotes" wordmark and still exports 1200x630 PNG.
- [ ] `npm run generate:brand` regenerates all raster assets deterministically from committed sources; running it twice leaves `git status` clean.
- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` pass.

## Background
- `app/icon.svg` (512 viewBox) and `app/apple-icon.svg` (180 viewBox, `rx=40` so transparent corners) use `<text>` "d" on a three-stop gradient.
- `public/icon.svg` duplicates the old icon and is what `public/manifest.json` references; `app/favicon.ico` and `public/favicon.ico` are identical 16/32 px ICOs.
- `app/layout.tsx` metadata lists `/favicon.ico`, `/icon.svg`, `/apple-icon.svg` and the manifest. iOS ignores SVG touch icons, so a PNG is needed.
- `app/components/Navigation.tsx` (~line 138) renders only a gradient-text "denotes" span. `app/page.tsx` has text-only brand at ~line 302 (hero h1) and ~line 669 (footer). The login page has no brand text.
- Theme is class-based (`dark`, `mono` on `<html>`, `ThemeProvider.tsx`); Tailwind `mono:` variant is used in Navigation. `styles/globals.css` `.mono` rules only recolour Tailwind gradients, not SVG fills.
- `sharp` 0.34.4 exists in `node_modules` and `package-lock.json` only as a transitive optional dependency of `next`; it is not in `package.json`. No ICO/PNG tooling is declared.
