# Proposal: auth-loading-state

## Problem Statement
On a hard load, `SessionProvider` (app/providers.tsx) has no initial session, so next-auth's `useSession()` status starts as `"loading"`. `app/page.tsx` does `if (status !== "authenticated") return <GuestHome />;`, so for the first few seconds a signed-in user sees the signed-out marketing page (with Sign in / Get started CTAs), which then swaps to the signed-in home. The owner reports this as "the app opens the login page for a few seconds then redirects to home". The same loading-equals-signed-out assumption exists in other places (Navigation shows a Login button; the login page has no signed-in handling).

## Goals
- Show a branded full-screen loader while the session status is `"loading"`, instead of any signed-out UI.
- One shared loader component used by the home page and `ProtectedRoute`.
- Remove the other signed-out flashes during `"loading"` (Navigation Login button, login form for an already signed-in user).
- Loader is accessible and respects `prefers-reduced-motion`; it renders correctly in the dark/light/mono themes.

## Non-Goals
- Passing a server session into `SessionProvider` from the root layout (would make every page dynamic; see design.md, Alternatives).
- Changing auth, session strategy, redirects after login, or middleware.
- Redesigning GuestHome / SignedInHome content.
- A loader for non-session loading states (data fetches inside pages).

## Acceptance Criteria
- [ ] With `useSession` status `"loading"`, the home page (`/`) renders a loader (`role="status"`, accessible name/text "Checking your session…") and does NOT render GuestHome content (no "Sign in" / "Get started" links) nor SignedInHome.
- [ ] With status `"unauthenticated"`, the home page renders GuestHome (Sign in / Get started present) and no loader.
- [ ] With status `"authenticated"`, the home page renders SignedInHome (with the global Navigation) and no loader.
- [ ] The loader shows the app Logo and a spinner/pulse on a dark slate full-screen background; animation classes are gated by `motion-safe:` (or equivalent) so nothing animates under `prefers-reduced-motion: reduce`.
- [ ] The loader uses no `.mono`-rewritten utilities (no `rounded-full` fill, no gradients, no `<nav>`), so it is not turned into a black blob/white bar in the mono theme.
- [ ] `ProtectedRoute` renders the shared loader (not the old "Loading..." spinner) while status is `"loading"`.
- [ ] `ProtectedRoute` renders nothing while `"unauthenticated"` (and still calls `router.push("/login")`), and renders children when `"authenticated"`.
- [ ] Navigation, while status is `"loading"`, renders neither the "Login" link (desktop and mobile menu) nor the signed-in controls; once `"unauthenticated"` it shows "Login", once `"authenticated"` it shows the profile/logout controls.
- [ ] The login page, while status is `"loading"` or `"authenticated"` (and not mid-submit), renders the shared loader instead of the form; for `"authenticated"` it calls `router.replace("/")`. For `"unauthenticated"` it renders the form as before.
- [ ] The login flow itself is unchanged: a successful credentials login still runs invite redemption before `router.push("/")` (the new redirect effect must not pre-empt it).
- [ ] GuestHome's own nav needs no change because GuestHome is only mounted for `"unauthenticated"` (verified by the home-page tests above).

## Background
- `app/page.tsx` (client component) uses `useSession()`; anything not `"authenticated"` returns `<GuestHome />` (comment even says "including the loading state").
- `app/providers.tsx` wraps children in a bare `<SessionProvider>`; `app/layout.tsx` stays static.
- `app/components/ProtectedRoute.tsx` shows a plain blue spinner + "Loading..." on a default (light/dark) background, returns null when unauthenticated and redirects via `router.push("/login")`.
- `app/components/Navigation.tsx` branches `status === "authenticated" ? <profile/logout> : <Login link>` in desktop (~line 168/307) and mobile (~line 392/455) sections, so "loading" shows "Login".
- `app/login/page.tsx` never reads the session; it only redirects after a successful submit. `LoginPage` wraps `LoginForm` in `Suspense` and renders `Navigation` above it.
- `styles/globals.css` `.mono` theme forces `.rounded-full` to black bg/white text, rewrites gradients and `nav` backgrounds; admin code avoids these (see `app/admin/components/ui.ts` and the AdminSidebar comment).
- `RagChatWidget`, `EmailVerificationBanner`, `LogoutButton` render nothing unless authenticated/with a session, so they do not flash.
