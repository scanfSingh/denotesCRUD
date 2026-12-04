# Signoff: auth-loader-animation

Generated: 2026-12-04
Branch: feature/auth-loader-animation

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All 9 tasks ticked |
| 2 Spec conformance | ✅ | Changes limited to Impacted Files; the mono fallback rules and class hooks are the conditional change design.md allows |
| 3 Acceptance criteria | ✅ | See below |
| 4 Safety & hygiene | ✅ | No data access, secrets, console.log or env vars; no new dependencies |
| 5 Jest | ✅ | 205 suites, 2257 tests pass |
| 6 tsc + build | ✅ | tsc clean; build succeeded |

## Acceptance Criteria
- [x] Spinner and animate-* removed — `app/components/AuthLoader.tsx:13-18`
- [x] 96px tile from brand constants — `AuthLoader.tsx:13`, `Logo.tsx:80-90`
- [x] Bowl draw keyframes (60, 0, -60; 2.4s ease-in-out infinite) — `styles/globals.css:290-294,305-308`
- [x] Pen animation, origin 40px 40px — `styles/globals.css:296-301,311-312`, `Logo.tsx:89`
- [x] Visible copy, sr-only label, aria-hidden — `AuthLoader.tsx:14-17`
- [x] Animation only in no-preference media block — `styles/globals.css:304-314`, tested in `Logo.test.tsx`
- [x] Keyframes in globals.css, no libs or inline style — `styles/globals.css`
- [x] Mono tile classes retained, no rounded-full, bg-gradient or nav — `Logo.tsx:72-80`
- [x] Static Logo unchanged by default — `Logo.tsx:35-50`, default-output test
- [x] Call sites unchanged — `app/page.tsx:15`, `app/login/page.tsx:494`, `ProtectedRoute.tsx:23`
- [x] tsc, jest and build pass

## Known issues
- Not covered by unit tests (jsdom cannot evaluate CSS): motion timing, pen and bowl sync, and the real mono render. A screenshot of the mono render (solid black tile) was inspected. The developer did not check `/login`, a protected route or emulated reduced motion in a browser; reduced-motion behaviour is verified only by the CSS-structure test.
- The scoped `.mono .logo-tile-*` rules also affect the static Logo (for example in navigation) under the mono theme. This makes the mono tile show a solid tile where the undefined `mono:` variant previously showed the gradient. Intended as a fix, but a visible change outside the loader.
- The `mono:` variant is not generated app-wide. This predates the change and is not addressed here.
