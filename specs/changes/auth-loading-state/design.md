# Design: auth-loading-state

## Approach
Treat `"loading"` as its own state everywhere instead of folding it into "signed out". Add one shared client component, `AuthLoader`, a full-screen dark slate (`bg-slate-950`) panel with the existing `Logo` (size ~48) and a subtle spinner, exposed as `role="status"` with visible/sr-only text "Checking your session…". `app/page.tsx` becomes a three-way branch (loading -> `AuthLoader`, unauthenticated -> `GuestHome`, authenticated -> signed-in layout). `ProtectedRoute` swaps its inline spinner for `AuthLoader`. Navigation hides its auth controls while loading, and the login page shows `AuthLoader` while loading/authenticated and redirects authenticated users home.

Decisions made automatically (owner asked for no questions):
- Loader is dark slate regardless of theme: the first paint is the same dark background GuestHome and SignedInHome use, so there is no light/dark flash on the swap.
- Spinner is an inline SVG (track circle + arc, `stroke="currentColor"`) animated with `motion-safe:animate-spin`; the Logo wrapper gets `motion-safe:animate-pulse`. Under reduced motion it is a static logo + static ring; the text label still conveys state. No `rounded-full`, gradients, or `<nav>` (the `.mono` theme rewrites those: `.mono .rounded-full` becomes a black fill, gradients/`nav` get forced colours). Solid slate colours only, same rule as `app/admin/components/ui.ts`.
- The spinner SVG is `aria-hidden`; the container is `role="status"` with `aria-live="polite"`, containing the text "Checking your session…" (visible under the logo, `text-slate-300`). Logo is rendered without wordmark-hiding conflicts (default `role="img" aria-label="denotes"` is fine inside the status region).
- `AuthLoader` is `min-h-screen` full-screen by default; no props needed (optionally `label` override defaulting to the text above).
- Navigation: while `status === "loading"` render an `aria-hidden` fixed-size placeholder (same width as the Login button, `invisible`) in place of the auth controls so the bar does not shift, in both desktop and mobile sections. Mobile menu: render nothing in the auth slot while loading.
- Login page: `LoginPage` is split so the session check sits in a small inner component. `loading` or `authenticated` -> `AuthLoader`; `unauthenticated` -> existing `Suspense` + `LoginForm`. Redirect effect: when `status === "authenticated"` and the form is not mid-submit, `router.replace("/")`. "Mid-submit" is guarded because `LoginForm` calls `signIn(..., { redirect: false })`, which flips status to authenticated before `await redeemInviteAction(invite)` finishes and `router.push("/")` runs; an unguarded effect could navigate away before the invite is redeemed. Implementation: put the effect inside `LoginForm`-adjacent logic that has access to `loading`/`googleLoading`, or lift a `submitting` ref/state; the success path never resets `loading`, so `!loading && !googleLoading` is a sufficient guard. While authenticated and mid-submit, the loader is rendered (the form unmounting is acceptable because the push is imminent) -- but to keep component state simple, render the loader only when not mid-submit and otherwise keep the form.
- GuestHome nav: no change. It is only mounted for `"unauthenticated"` after the page.tsx fix.
- Other `useSession` consumers (`RagChatWidget`, `EmailVerificationBanner`, `LogoutButton`, `ShareTopicsModal`, profile page) already render nothing / non-signed-out UI when not authenticated, so they are left alone. `app/profile/page.tsx` is checked by the developer for any `status !== "authenticated"` fallthrough; fix only if it shows signed-out UI.

Alternatives considered:
- **Pass a server session into `SessionProvider` from the root layout** (`auth()` in `app/layout.tsx`, `<SessionProvider session={session}>`): would remove the loading state entirely, but calling `auth()` (cookies/headers) in the root layout makes every page dynamic and gives up static rendering/caching for the marketing and legal pages. Rejected by the owner's constraint; revisit only if the loader proves insufficient.
- Server-side redirect/middleware for `/`: no middleware exists in the repo, and `/` must stay public for guests; out of scope.
- Hiding everything (blank screen) while loading: worse perceived performance and no accessibility signal than a branded status loader.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| app/components/AuthLoader.tsx | add | Shared full-screen loader; client-safe, no hooks required. |
| app/page.tsx | modify | Three-way branch on status; remove "(including the loading state)" comment. |
| app/components/ProtectedRoute.tsx | modify | Use `AuthLoader`; still `null` when unauthenticated; keep redirect effect. |
| app/components/Navigation.tsx | modify | Hide Login link / auth controls while `status === "loading"` (desktop ~L307, mobile ~L455) using a placeholder. |
| app/login/page.tsx | modify | `useSession`; loader for loading/authenticated; `router.replace("/")` for authenticated, guarded against mid-submit. |
| app/components/__tests__/AuthLoader.test.tsx | add | Loader unit tests. |
| app/__tests__/home-page.test.tsx | modify | Add loading-state case; keep existing unauthenticated/authenticated cases. |
| app/components/__tests__/ProtectedRoute.test.tsx | add | Three states + redirect. |
| app/components/__tests__/Navigation.test.tsx | modify | Add loading/unauthenticated cases (make `useSession` mock status-switchable). |
| app/login/__tests__/page.invite.test.tsx | modify | Its `next-auth/react` mock only exports `signIn`; add `useSession` returning unauthenticated. |
| app/login/__tests__/page.session.test.tsx | add | Loading/authenticated/unauthenticated login-page behaviour. |

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| None added or changed | n/a | n/a | n/a |

## UI
- `AuthLoader` (`app/components/AuthLoader.tsx`): wrapper `div` `role="status"` `aria-live="polite"`, `min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-950 text-slate-300`. Children: `<Logo size={48} />` in a `motion-safe:animate-pulse` wrapper, an `aria-hidden` SVG spinner (`motion-safe:animate-spin`, `text-sky-400` arc on `text-slate-700` track), and `<p className="text-sm">Checking your session…</p>`. Add `data-testid="auth-loader"` as a stable hook. Plain function component usable from client or server components.
- `app/page.tsx` stays a client component; `ProtectedRoute`, Navigation and login page are already client components.
- No new routes.

## Feature Flag / Env
None. This is a bug fix to existing behaviour; no flag and no new env vars.
