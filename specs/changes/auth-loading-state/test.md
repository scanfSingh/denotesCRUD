# Test Plan: auth-loading-state

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Home, status loading -> loader, no guest/signed-in UI | `getByRole("status")` has text "Checking your session…"; `queryByRole("link", {name: /sign in/i})` and "Get started" are null; global-nav test id absent | app/__tests__/home-page.test.tsx | next-auth/react (`mockStatus = "loading"`), app/actions, Navigation (existing mocks) |
| 2 | Home, unauthenticated -> GuestHome | "Sign in" and "Get started" links present; `queryByRole("status")` null | app/__tests__/home-page.test.tsx | same |
| 3 | Home, authenticated -> SignedInHome | global nav present, no `status` role loader, no guest CTAs | app/__tests__/home-page.test.tsx | same |
| 4 | Loader shows Logo + spinner, reduced-motion safe | Logo (`getByRole("img", {name: "denotes"})`) inside status region; spinner element's class contains `motion-safe:animate-spin` and no bare `animate-spin`/`animate-pulse` token | app/components/__tests__/AuthLoader.test.tsx | none |
| 5 | Mono-safe loader | Container tree has no `rounded-full`, no `bg-gradient` classes, and no `nav` element | app/components/__tests__/AuthLoader.test.tsx | none |
| 6 | ProtectedRoute loading -> shared loader | `getByRole("status")` present, children absent, old "Loading..." text absent | app/components/__tests__/ProtectedRoute.test.tsx | next-auth/react, next/navigation |
| 7 | ProtectedRoute unauthenticated/authenticated | unauthenticated: container empty and `push("/login")` called once; authenticated: children rendered, no push | app/components/__tests__/ProtectedRoute.test.tsx | same |
| 8 | Navigation loading/unauthenticated/authenticated | loading: no "Login" link and no profile/logout controls; unauthenticated: "Login" link to /login; authenticated: existing controls | app/components/__tests__/Navigation.test.tsx | next-auth/react (switchable status), next/navigation, app/actions, ThemeToggle, FeatureFlagsProvider |
| 9 | Login page loading/authenticated -> loader (+ replace) | loading: `getByRole("status")`, no email input, no `replace`; authenticated: loader, no form, `replace("/")` called | app/login/__tests__/page.session.test.tsx | next-auth/react (`useSession`, `signIn`), next/navigation, ../../actions, ../../invite-actions, Navigation |
| 10 | Login page unauthenticated -> form | email input and Sign in button visible, no loader, no `replace` | app/login/__tests__/page.session.test.tsx | same |
| 11 | Login flow unchanged (invite redeemed before push) | existing invite tests still pass with `useSession` unauthenticated; additionally a test where status flips to authenticated mid-submit asserts `replace` is not called while `loading` and `push("/")` still follows `redeemInviteAction` | app/login/__tests__/page.invite.test.tsx, page.session.test.tsx | same plus `mockRedeem` |
| 12 | GuestHome nav needs no change | Covered by #1/#2: guest nav links only exist when unauthenticated | app/__tests__/home-page.test.tsx | same |

## Notes
- Actual animation and `prefers-reduced-motion` behaviour (CSS media query), and the visual result in the `.mono` theme, cannot be verified in jsdom; tests assert class tokens only (criteria 4 and 5 are partially structural). The reviewer should record real-browser reduced-motion and mono rendering as explicit manual gaps.
- Hard-load timing (the real few-seconds delay) is not unit-testable; covered by the status-driven tests above.
- Tests use `useSession` mocked per state, Testing Library, `getByRole` preferred; mock next-auth, next/navigation, Mongo-backed actions.
