# Signoff: auth-loading-state

Generated: 2026-12-02
Branch: feature/auth-loading-state (f27eb3b)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All boxes ticked |
| 2 Spec conformance | ✅ | Only Impacted Files touched; no hallucinated imports; no stubs |
| 3 Acceptance criteria | ✅ | See below; no tests deleted/skipped (one old "loading = guest" home test intentionally replaced) |
| 4 Safety & hygiene | ✅ | No server actions/env/secrets; no console.log |
| 5 Jest | ✅ | 198 suites, 2217 tests pass |
| 6 tsc + build | ✅ | Both exit 0 |

## Acceptance Criteria
- [x] Home loading -> loader, no guest/signed-in UI — `app/page.tsx:15`; test `app/__tests__/home-page.test.tsx` "Home page (loading)"
- [x] Home unauthenticated -> GuestHome, no loader — `app/page.tsx:16`; home-page test
- [x] Home authenticated -> SignedInHome — `app/page.tsx:18`; existing authenticated tests
- [x] Loader has Logo + motion-safe spinner/pulse on dark slate — `app/components/AuthLoader.tsx:11-24`; AuthLoader.test.tsx
- [x] Mono-safe (no rounded-full, gradient classes, nav) — `AuthLoader.tsx`; AuthLoader.test.tsx
- [x] ProtectedRoute uses shared loader — `app/components/ProtectedRoute.tsx:22-24`; ProtectedRoute.test.tsx
- [x] ProtectedRoute null + push("/login") when unauthenticated, children when authenticated — `ProtectedRoute.tsx`; ProtectedRoute.test.tsx
- [x] Navigation hides Login/auth controls while loading — `app/components/Navigation.tsx:307,456`; Navigation.test.tsx
- [x] Login page loader for loading/authenticated, replace("/") — `app/login/page.tsx:475-493`; page.session.test.tsx
- [x] Login flow unchanged, replace guarded mid-submit — `app/login/page.tsx:38-43,480-485`; page.session.test.tsx mid-submit test + page.invite.test.tsx
- [x] GuestHome unchanged, only mounted when unauthenticated — covered by home-page tests

## Known issues
None blocking. Manual gaps per test.md: real-browser `prefers-reduced-motion` behaviour and the `.mono` theme rendering are not verifiable in jsdom (only class tokens are asserted); hard-load timing is not unit-testable.
