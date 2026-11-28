# Tasks: note-it-down-logo

## Implementation Checklist
- [x] Create `lib/brand/logo.ts` with viewBox, colours, tile radius, the three geometry variants and `variantForSize(size)` (<=20 micro, 21-32 compact, >=33 detailed; dot shown when size >= 64).
- [x] Create `app/components/Logo.tsx` rendering the SVG from `lib/brand/logo.ts`, with `size`, `variant`, `showWordmark`, `className`, `wordmarkClassName`, accessibility rules, and mono-theme tile/glyph classes.
- [x] Hand-write `app/icon.svg` (compact geometry, rounded tile, no `<text>`).
- [x] Hand-write `app/apple-icon.svg` (full-bleed 180 tile, detailed glyph, no `rx`).
- [x] Copy `app/icon.svg` to `public/icon.svg`.
- [x] Add `sharp` devDependency (^0.34.4, already in lockfile) and `generate:brand` npm script in `package.json`.
- [x] Write `scripts/generate-brand-assets.js` (PNG 192/512/maskable-512/apple-touch 180, hand-built PNG-in-ICO 16/32/48; maskable glyph scaled to 80% safe zone).
- [x] Run `npm run generate:brand` and commit outputs (`public/icons/*`, `public/apple-touch-icon.png`, `app/favicon.ico`, `public/favicon.ico`); run twice to confirm clean tree.
- [x] Update `public/manifest.json` icons (any + maskable PNGs, SVG) and `theme_color`.
- [x] Update `icons.apple` in `app/layout.tsx` to include `/apple-touch-icon.png`.
- [x] Update `app/opengraph-image.tsx` to render the mark tile plus wordmark.
- [x] Update `app/components/Navigation.tsx` brand link to use `Logo` (with mono wordmark colour).
- [x] Update `app/page.tsx` hero and footer to use `Logo`.
- [x] Add `app/components/__tests__/Logo.test.tsx`.
- [x] Extend `app/components/__tests__/Navigation.test.tsx`.
- [x] Add `app/__tests__/brand-assets.test.ts`.
- [x] Fix any `app/__tests__/home-page.test.tsx` queries broken by the added mark.
- [x] Add a "Brand assets" section to `QUICK_START.md` describing `npm run generate:brand`.

## Notes
- Order matters: geometry data -> component -> static SVGs -> script -> generated binaries -> metadata/manifest -> pages -> tests/docs.
- `/icon.svg` exists in both `app/` and `public/`; keep them byte-identical.
- Do not use SVG `<text>` anywhere in logo assets; the OG image's wordmark is a normal satori text node, which is fine.
- Satori (OG image) has limited SVG support: use a CSS-gradient `div` for the tile and plain `<path>/<rect>/<circle>` in the `<svg>`; verify visually via `/opengraph-image` in dev.
- Verify the mono theme manually by toggling the theme in the UI (`mono` class on `<html>`).
- Do not touch `public/banner-*.svg` (non-goal).
