# Design: note-it-down-logo

## Approach
Single source of truth for geometry in `lib/brand/logo.ts` (plain data: viewBox 64, three variants, colours, tile radius, `variantForSize(px)`). `app/components/Logo.tsx` (server-compatible, no hooks beyond `useId` for the gradient id; no `"use client"` needed since `useId` works in server components) renders the SVG from that data. `app/opengraph-image.tsx` (edge) reuses the same data. Static files (`icon.svg`, `apple-icon.svg`, `public/icon.svg`) are hand-authored from the same numbers; a Jest test asserts the path strings match the shared data so they cannot drift.

Variants (64 viewBox; bowl path `M35 45.5A10.5 10.5 0 1 1 35 32.5`, round caps):
| Variant | Used when | Bowl stroke | Pen |
| ------- | --------- | ----------- | --- |
| `detailed` | size >= 33 | 6 | body `rect 35,9,9x29 rx2.5` white; cap `rect 35,9,9x6 rx2.5` #C4B5FD; nib `M35 38h9l-4.5 10z`; tip dot `circle 39.5,47 r1.6` #4F46E5 only when size >= 64 |
| `compact` | 21-32 | 7 | `rect 35,9,10x29 rx2.5` + nib `M35 38h10l-5 10z`, no cap/dot |
| `micro` | <= 20 | 8 | single path `M35 9h10v29l-5 10-5-10z` |

Tile: rounded rect, `rx = 22% * 64 = 14.08`, fill `linear-gradient(135deg,#4F46E5,#7C3AED)` (SVG gradient x1=0 y1=0 x2=1 y2=1 in objectBoundingBox). Mono: a second solid `#000` rect shown only under `.mono`; the gradient rect gets `mono:hidden`, the solid rect `hidden mono:block`; glyph fills use `mono:` classes (cap `#FFFFFF`, dot `#000`). Dark mode needs no change (white glyph on indigo reads on dark surfaces); no ring added.

Raster assets: new `scripts/generate-brand-assets.js` (CommonJS, like the other scripts) uses `sharp` to rasterise the committed SVG sources: it reads `app/icon.svg` and `app/apple-icon.svg` (the single sources of truth for the static assets, themselves checked against `lib/brand/logo.ts` by a test) and builds the maskable source by wrapping the `apple-icon.svg` glyph in a `transform` scale of 0.8 about the centre. Outputs: `public/icons/icon-192.png`, `icon-512.png` (from `apple-icon.svg` geometry so 192/512 get the detailed mark), `icon-maskable-512.png`, `public/apple-touch-icon.png` (180), and `favicon.ico`. ICO is written by hand (6-byte header + 16-byte directory entries + embedded PNG blobs for 16, 32, 48 from the compact/micro `icon.svg`); no ICO package needed. Output is deterministic (fixed sharp settings, no timestamps); the script also copies `app/icon.svg` to `public/icon.svg` and the ICO to both `app/favicon.ico` and `public/favicon.ico`. `sharp` is added as a `devDependency` at `^0.34.4`: it is already resolved in `package-lock.json` and installed as next's optional dependency, so this adds no new download or lockfile weight and just makes the script's requirement explicit. Developers run `npm run generate:brand` only when the mark changes; outputs are committed so CI/Vercel builds do not need it.

apple-icon: full-bleed 180x180 `<rect width=180 height=180>` gradient, no `rx` (iOS rounds it), glyph at detailed geometry scaled into the centre (about 70%). Also ship `public/apple-touch-icon.png` because iOS ignores SVG.

favicon-appropriate `icon.svg`: tile with rounded corners, compact geometry (no cap/dot) at 64 viewBox, which stays legible at 16-32 px; ICO 16 px image uses the micro variant.

Feature flag decision: none. This is a visual-identity swap with no behaviour, data or route to gate; static metadata files (`icon.svg`, favicon, manifest) cannot be conditionally served by a runtime `NEXT_PUBLIC_FF_*` flag, so a flag would gate only half the surfaces and leave an inconsistent brand. Rollback is `git revert`. This deviates deliberately from the "every feature gets a flag" convention in the denotes-project skill; the reviewer should accept this reasoning.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/brand/logo.ts | add | Geometry data, colours, `variantForSize` |
| app/components/Logo.tsx | add | `Logo` (mark + optional wordmark); props `size`, `variant?`, `showWordmark?`, `className?`, `wordmarkClassName?` |
| app/components/Navigation.tsx | modify | Replace span at ~line 138 with `<Logo size={32} showWordmark />`; wordmark keeps gradient text, mono variant black |
| app/page.tsx | modify | Footer (~669) uses `Logo` with wordmark; hero (~302) gets mark (size 72) above the h1 |
| app/icon.svg | replace | Compact geometry, rounded tile, no `<text>` |
| app/apple-icon.svg | replace | Full-bleed tile, detailed glyph |
| public/icon.svg | replace | Copy of `app/icon.svg` (manifest references it) |
| app/favicon.ico, public/favicon.ico | regenerate | 16/32/48 PNG-in-ICO |
| public/icons/icon-192.png, icon-512.png, icon-maskable-512.png | add | Generated |
| public/apple-touch-icon.png | add | Generated, 180x180 |
| public/manifest.json | modify | Add PNG any + maskable icons; `theme_color` -> `#4F46E5` |
| app/layout.tsx | modify | `icons.apple` adds `/apple-touch-icon.png` (sizes 180x180) before the SVG |
| app/opengraph-image.tsx | modify | Mark tile (div gradient + inline `<svg>` paths) beside wordmark text; remove gradient-text-only logo |
| scripts/generate-brand-assets.js | add | Deterministic sharp-based generator |
| package.json | modify | `generate:brand` script; `sharp` devDependency |
| app/components/__tests__/Logo.test.tsx | add | See test.md |
| app/components/__tests__/Navigation.test.tsx | modify | Mark assertions |
| app/__tests__/brand-assets.test.ts | add | File/dimension/no-`<text>` checks |
| app/__tests__/home-page.test.tsx | modify (if needed) | Only if brand text queries break |

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| None new. `/opengraph-image` (existing metadata route, public) | No | none | 1200x630 PNG |

## UI
- `Logo` is a Server Component (no state/effects), usable inside the client `Navigation`. SVG `viewBox="0 0 64 64"`, `width/height=size`. Gradient id from `useId()` to avoid duplicate-id clashes when several logos render.
- Accessibility: no wordmark -> `<svg role="img" aria-label="denotes">`; wordmark -> svg `aria-hidden="true" focusable="false"` and a visible "denotes" span.
- Navigation: `<Link href="/" className="flex items-center gap-2">` containing Logo; the wordmark span keeps existing classes plus `mono:` black text (gradient text is transparent in mono otherwise).
- Landing page keeps its blue/sky wordmark colours; only the mark is added.
- Mono theme: black tile, white glyph, black wordmark.

## Feature Flag / Env
None (reasoning above). No new env vars. `NEXT_PUBLIC_*` unaffected. Document `npm run generate:brand` in a short "Brand assets" note in README.md? README is generic template text, so add the note to `QUICK_START.md` instead.
