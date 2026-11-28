# Signoff: note-it-down-logo

Generated: 2026-11-28
Branch: feature/note-it-down-logo (uncommitted working tree vs main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | PASS | All tasks `[x]` |
| 2 Spec conformance | PASS | Geometry matches mockup F (bowl path, stroke 6/7/8, cap #C4B5FD, nibs, dot r1.6 at 140/168 scale, 135deg #4F46E5->#7C3AED, 22% radius). Files match design Impacted Files. |
| 3 Acceptance criteria | PASS | See below; tests assert behaviour |
| 4 Safety & hygiene | PASS | No secrets, no env changes, no debug logs (only the script's completion message), no tests deleted/skipped |
| 5 Jest | PASS | 62 suites, 486 tests |
| 6 tsc + build | PASS | `tsc --noEmit` exit 0; `npm run build` exit 0 |

## Specific checks
- package-lock.json: `npm ci --dry-run` exits 0. The lock diff is the one `sharp ^0.34.4` line in root devDependencies, matching package.json. `npm install --package-lock-only` with network adds only 60 lines of unrelated `@tailwindcss/oxide-wasm32-wasi` bundled entries. The same drift appears when run against main's lock, so it is pre-existing and not caused by this change.
- `npm run generate:brand` is deterministic: md5 of all outputs identical before and after, and the file set in `git status` is unchanged.
- Icons: no `<text>` in icon.svg, apple-icon.svg or public/icon.svg. public/icon.svg is byte-identical to app/icon.svg. apple-icon root rect has no `rx` (full-bleed). Both favicon.ico copies are identical. PNGs are 192, 512, 512 (maskable) and 180. All manifest icon paths exist.
- Logo a11y: no wordmark gives `role="img"` and `aria-label="denotes"`. With wordmark the svg is `aria-hidden` and the visible text is the name. Mono uses a hidden-by-default solid black tile (`hidden mono:block`) and a gradient tile with `mono:hidden`. Cap uses `mono:fill-white` and dot uses `mono:fill-black`. Dark needs no change, per design.
- Recorded gaps (visual fidelity at each size, mono/dark rendering, device maskable and iOS, satori render of the OG image) cannot be checked in jsdom. Tests cover the data and class strings, and the build compiles `/opengraph-image`. The gaps are justified.

## Acceptance Criteria
- [x] Logo inline SVG, no `<text>` — `app/components/Logo.tsx:46-96`; test `Logo.test.tsx:9`
- [x] Detailed geometry and dot at >= 64 — `lib/brand/logo.ts:34-62`; `Logo.tsx:31`
- [x] Compact geometry — `lib/brand/logo.ts:43-50`
- [x] Micro geometry — `lib/brand/logo.ts:51-58`
- [x] `variant` override — `Logo.tsx:29`
- [x] a11y rules — `Logo.tsx:34-36`
- [x] Mono and gradient tile, 22% radius — `Logo.tsx:58-72`, `lib/brand/logo.ts:8`
- [x] Navigation brand — `app/components/Navigation.tsx:141-145`
- [x] Landing hero and footer — `app/page.tsx:301`, `app/page.tsx:670-674`
- [x] icon.svg and apple-icon.svg — `app/icon.svg`, `app/apple-icon.svg`
- [x] public/icon.svg and ICOs — `public/icon.svg`, `app/favicon.ico`, `public/favicon.ico`
- [x] PNG set — `public/icons/*`, `public/apple-touch-icon.png`
- [x] Manifest and layout — `public/manifest.json:14-40`, `app/layout.tsx:97`
- [x] OG image — `app/opengraph-image.tsx:64-107`; test `opengraph-image.test.tsx`
- [x] Deterministic `generate:brand` — `package.json`, `scripts/generate-brand-assets.js`
- [x] tsc, jest, build pass

## Known issues
- Pre-existing and out of scope: dangling `/og-image.png` reference and manifest screenshot. `public/banner-*.svg` still contain `<text>` (non-goal).
- Pre-existing lock drift: `npm install --package-lock-only` would add 60 lines of tailwind wasm entries on main as well. It does not affect `npm ci`.
- Feature flag intentionally omitted, with the reasoning in design.md (accepted).
