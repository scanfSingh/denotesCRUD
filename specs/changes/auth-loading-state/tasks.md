# Tasks: auth-loading-state

## Implementation Checklist
- [x] Create `app/components/AuthLoader.tsx`: `role="status"`, "Checking your session…" text, Logo, `motion-safe:` spinner/pulse, dark slate full-screen, no `.mono`-rewritten utilities.
- [x] Add `app/components/__tests__/AuthLoader.test.tsx`.
- [x] Update `app/page.tsx`: loading -> `<AuthLoader />`, unauthenticated -> `<GuestHome />`, authenticated -> signed-in layout.
- [x] Update `app/__tests__/home-page.test.tsx` with a loading-state case (no Sign in / Get started, loader present) and confirm unauthenticated/authenticated cases.
- [x] Update `app/components/ProtectedRoute.tsx` to render `<AuthLoader />` while loading (keep null + `router.push("/login")` when unauthenticated).
- [x] Add `app/components/__tests__/ProtectedRoute.test.tsx`.
- [x] Update `app/components/Navigation.tsx` desktop and mobile auth sections: no Login link while loading; fixed-size invisible placeholder on desktop.
- [x] Extend `app/components/__tests__/Navigation.test.tsx` with loading and unauthenticated cases.
- [x] Update `app/login/page.tsx`: use `useSession`; loader for loading/authenticated; guarded `router.replace("/")` for authenticated; form for unauthenticated; invite-redeem-then-push path unchanged.
- [x] Fix `app/login/__tests__/page.invite.test.tsx` mock (add `useSession` -> unauthenticated) and confirm it still passes.
- [x] Add `app/login/__tests__/page.session.test.tsx`.
- [x] Skim `app/profile/page.tsx` and other `useSession` consumers for signed-out UI during loading; fix only if one shows it (note outcome in tasks.md). Outcome: none show signed-out UI while loading (profile shows its loading state; RagChatWidget returns null); no changes.
- [x] Run `npx tsc --noEmit`, `npm test`.

## Notes
- Order: AuthLoader first; page.tsx, ProtectedRoute and login all depend on it.
- Pages that mock `ProtectedRoute` (mock-interview, friends tests) are unaffected.
- Do not touch `app/layout.tsx` / `app/providers.tsx` (no server session; see design.md).
- `jest-dom` matchers: confirm they are available in the Jest setup before using `toBeInTheDocument`; otherwise assert with `getBy*`/`queryBy*`.
