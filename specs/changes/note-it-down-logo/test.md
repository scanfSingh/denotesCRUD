# Test Plan: note-it-down-logo

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Logo renders inline SVG, no `<text>` | `container.querySelector("text")` is null; path/rect/circle present | app/components/__tests__/Logo.test.tsx | none |
| 2 | Detailed variant at size >= 33 | size 48: bowl path `M35 45.5A10.5 10.5 0 1 1 35 32.5` stroke-width 6, cap rect fill `#C4B5FD`, nib `M35 38h9l-4.5 10z`, no dot | Logo.test.tsx | none |
| 3 | Dot only at size >= 64 | size 64/140 has `circle` r=1.6; size 48 has none | Logo.test.tsx | none |
| 4 | Compact variant 21-32 | size 32: stroke-width 7, nib `M35 38h10l-5 10z`, no `#C4B5FD` rect, no circle | Logo.test.tsx | none |
| 5 | Micro variant <= 20 | size 20: stroke-width 8, path `M35 9h10v29l-5 10-5-10z`, no rect pen | Logo.test.tsx | none |
| 6 | `variant` override | size 100 with `variant="micro"` renders micro geometry | Logo.test.tsx | none |
| 7 | `variantForSize` boundaries | 20->micro, 21->compact, 32->compact, 33->detailed | lib/brand/__tests__/logo.test.ts | none |
| 8 | Accessibility | no wordmark: `getByRole("img", {name:"denotes"})`; with wordmark: no img role, svg `aria-hidden="true"`, text "denotes" visible, only one "denotes" accessible name | Logo.test.tsx | none |
| 9 | Mono rendering | tile gradient element has `mono:hidden`, solid tile has `hidden mono:block`, with fill `#000`; cap/dot carry `mono:` fill classes | Logo.test.tsx | none |
| 10 | Tile gradient and radius | gradient stops `#4F46E5`/`#7C3AED`; tile `rx` = 14.08; two Logos on one page have distinct gradient ids | Logo.test.tsx | none |
| 11 | Navigation shows mark | `getByRole("link", {name: "denotes"})` with href `/` contains an `svg` of width 32 and the text "denotes" | app/components/__tests__/Navigation.test.tsx | existing next-auth, next/navigation, actions, ThemeToggle mocks |
| 12 | Landing page shows mark | footer and hero contain the Logo svg; existing home-page assertions still pass | app/__tests__/home-page.test.tsx | existing mocks |
| 13 | icon.svg / apple-icon.svg / public/icon.svg | files exist, contain no `<text`, contain the bowl path; apple-icon has no `rx=` on its root rect; public/icon.svg equals app/icon.svg | app/__tests__/brand-assets.test.ts | fs only |
| 14 | SVG files match shared geometry | each static SVG contains path strings from `lib/brand/logo.ts` | brand-assets.test.ts | fs only |
| 15 | ICO files | header bytes `00 00 01 00`, image count 3, sizes 16/32/48; app and public copies identical | brand-assets.test.ts | fs only |
| 16 | PNG icons | PNG signature; IHDR width/height 192, 512, 512 (maskable), 180 (apple-touch) | brand-assets.test.ts | fs only |
| 17 | Manifest and layout reference assets | manifest has icons with purposes `any` and `maskable` pointing at existing files; every manifest icon `src` exists under `public/` (except `/icon.svg`, `/favicon.ico` also exist) | brand-assets.test.ts | fs only |
| 18 | OG image uses mark | `app/opengraph-image.tsx` source imports from `lib/brand/logo` and `size` is 1200x630; default export returns an ImageResponse | app/__tests__/opengraph-image.test.tsx | mock `next/og` ImageResponse to capture the element tree |
| 19 | Deterministic generation | script defined as `generate:brand` in package.json and file `scripts/generate-brand-assets.js` exists | brand-assets.test.ts | fs only |
| 20 | tsc / jest / build pass | n/a (reviewer gate) | n/a | n/a |

## Notes
- Not unit-testable (reviewer records as explicit gaps): visual fidelity of the mark vs mockup at each size, actual mono/dark appearance, maskable safe-zone look on a real device, satori rendering of the OG image, iOS home-screen icon. Verify manually in the browser; the maskable glyph bounds can additionally be checked in the script by asserting the scaled bbox lies within the 80% circle.
- Criterion 20 and "running generation twice leaves a clean tree" are verified by the reviewer running commands, not by Jest (Jest must never invoke sharp as part of the suite).
- Tailwind `mono:` classes are asserted as class strings; CSS is not computed in jsdom.

## Implementation notes (developer)
- Gaps (justified, manual verification): visual fidelity vs mockup, mono/dark appearance (Tailwind `mono:` asserted as class strings only), maskable safe zone on device, satori rendering of OG image (Jest mocks `next/og` and asserts the element tree), iOS home-screen icon. Criterion 20 and generate-twice-is-clean are reviewer commands; I ran generation twice and md5 of all outputs was identical.
- Glyph is drawn at 5/6 of the tile (mockup: 140px glyph in 168px tile) via a group transform; path strings are unchanged.
