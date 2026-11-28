# Design: home-guest-redesign

## Approach
Extract the guest page into a new client component `app/components/home/GuestHome.tsx` (with small presentational sub-parts in the same file) and make `app/page.tsx` a thin switch: `status === "authenticated"` renders the existing shell (`<Navigation />`, background, `<SignedInHome />`, signed-in footer) exactly as today; otherwise it renders `<GuestHome />`. Guest covers `loading` too, preserving today's behaviour that guests and the first/SSR render get the marketing content (SEO).

Navigation decision: the global `Navigation` is rendered by `app/page.tsx` itself (not by `app/layout.tsx`), so the guest branch simply does not render it. The mockup's nav (logo + "denotes", Sign in, Get started) is page-local inside `GuestHome`. This avoids a double nav, and drops the global nav's guest extras (theme toggle, Home link). Accepted: the guest page is a dark slate-950 canvas in every theme, so a theme toggle would do nothing visible there.

Routes: Sign in and Get started both go to `/login` (exists, `app/login/page.tsx`). Register is an in-page toggle on `/login` with no URL/param, so "Get started" cannot deep-link to create-account without changing the login page, which is out of scope (recorded as a possible follow-up). The "Demo" link to `/app-demo` is dropped (not in the mockup); `/app-demo` route is left alone.

Mono-safety and contrast: all fills are solid. Primary buttons `bg-indigo-600 hover:bg-indigo-500 text-white`; nav/CTA-band "Get started" `bg-slate-50 text-slate-900`; the h1 second line uses solid `text-indigo-300` (the mockup's gradient text is replaced; gradient text with `bg-clip-text text-transparent` would vanish under `.mono`). Logo uses the existing `Logo` component (its tile already has a mono variant) with a solid-colour wordmark class. Text: headings `text-slate-50`, body `text-slate-300`, card/footer text `text-slate-400`, never `text-slate-500`. Icon colours are the mockup's stroke colours as solid Tailwind `text-*-400` classes on the SVG (`stroke="currentColor"`). Focus ring: `focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950` on every link.

Claim review (copy verified against code; changes from the mockup recorded):
| Mockup copy | Reality | Final copy |
| --- | --- | --- |
| Hero: "...Practise for interviews and see exactly what to revise next." | Mock interview is off by default (`interview.enabled` is `=== "true"`); "revise next" needs `progressTracking` | Sentence 2 shown only when `interview.enabled`; "Write topics, link related ideas, track tasks and share with friends." always |
| Topics & subjects: "Nest topics under parents, group them by subject, write with rich text." | Topics have parents/children, subjects and a Tiptap editor (gated by `notes.richTextEditor`) | "Nest topics under parents, group them by subject and write with rich text." Card only when `topics.enabled`. Unchanged apart from punctuation; if `notes.richTextEditor` is off, use "Nest topics under parents and group them by subject." |
| Linked ideas: "Connect related topics and jump between them in one click." | `linkedTopics` on topics, navigable | Unchanged. Card only when `topics.enabled` |
| Tasks: "Keep a to-do list next to your notes and assign tasks to friends." | Tasks can be assigned to friends only (`assignedTo`, friends list) | "Keep a to-do list next to your notes and assign tasks to your friends." Only when `notes.tasks`; "and assign..." clause dropped if `social.friends` is off |
| Share with friends: "Send topics to friends; they read them in a clean, read-only view." | Shared topics are read-only for recipients (`app/shared-topics`) | Unchanged (accurate). Card only when `topics.sharing` and `social.sharedTopics` |
| Mock interviews: "Practise, get a score per answer, and follow a learning plan." | Per-answer scores need `progressTracking`, plan needs `learningPlan` | "Practise with a mock interview and get feedback on your answers." plus " Track your scores and follow a learning plan." only when both `progressTracking` and `learningPlan` are on. Card only when `interview.enabled` |
| Private by default: "Your notes are yours; only what you share is visible to others." | Data scoped by user id; sharing is explicit, to friends | Unchanged. Always shown |
Removed old-page claims: "enterprise-grade security", "Rich Content ... images", "Never miss a deadline" (no deadlines/reminders), "Smart Linking" (not smart), "No credit card required" (unverifiable). The CTA band "free account in under a minute" is mockup-approved copy; kept (registration is a single form).

Responsive: nav `h-[60px] px-4 sm:px-8`; hero `flex flex-col lg:flex-row gap-10 lg:gap-14 items-center`, h1 `text-4xl sm:text-5xl lg:text-6xl`; preview below the text on phone, inner sidebar hidden under `sm` (`hidden sm:flex`) so the mock never overflows; feature grid `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`; CTA band stacks (`flex-col sm:flex-row`); footer wraps. All links `min-h-11` (44px) with horizontal padding; footer links `inline-flex items-center min-h-11 px-2`.

Feature flag decision: none. Same reasoning as `home-signed-in-redesign`: a redesign of an existing page, not a new feature; each card is gated by the flag of the feature it describes; a "new guest home" flag would keep the old overclaiming layout reachable. Rollback by revert.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `app/page.tsx` | modify | Remove `features` array, guest hero, guest features section, old closing CTA, the `testDatabaseConnection` effect/state (`isConnected`, `loading`) and its import, `Logo` use for guests, all `text-slate-500`. Render `<GuestHome />` for non-authenticated; authenticated branch keeps Navigation + background + SignedInHome + footer (footer shows only the signed-in links Tasks/Topics/Friends/Shared). Drop now-unused `Link`/`Logo` imports only if unused. |
| `app/components/home/GuestHome.tsx` | create | Client component: nav, hero, preview figure, features, CTA band, footer. Reads `useFeatureFlags()`. |
| `app/components/home/guestFeatures.ts` | create | Pure `getGuestFeatures(flags)` returning the ordered card list (id, title, description, icon key) after gating and copy rules; makes gating unit-testable. Icon SVGs live in GuestHome keyed by id. |
| `app/__tests__/home-page.test.tsx` | modify | Guest describe block rewritten; signed-in block untouched. |
| `app/components/home/__tests__/GuestHome.test.tsx` | create | Section/link/a11y tests. |
| `app/components/home/__tests__/guestFeatures.test.ts` | create | Gating and copy tests. |
| `specs/changes/home-guest-redesign/mockups/Guest.dc.html` | create | Copy of approved mockup (done). |

Verified existing: `app/page.tsx`, `app/components/Logo.tsx`, `app/components/Navigation.tsx`, `app/login/page.tsx`, `app/app-demo/page.tsx`, `app/components/FeatureFlagsProvider.tsx`, `lib/featureFlags.ts`, `app/__tests__/home-page.test.tsx`, `app/components/home/`.

## Data Model
None.

## Server Actions / API
None added or called by the guest page. `testDatabaseConnection` (`app/actions.ts`) is no longer called from `/`; the action itself is left in place (check with grep for other callers; do not delete in this change).
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| (none) | n/a | n/a | n/a |

## UI
- `GuestHome` is a client component (needs `useFeatureFlags`). Structure: wrapper `min-h-screen bg-slate-950 text-slate-50`; `<header>` with `<nav aria-label="Main">`; `<main>` with hero `<section aria-labelledby="hero-h">` (the only `h1`, id `hero-h`), features `<section aria-labelledby="feat-h">` (`h2` + `h3` per card, cards in `<ul>/<li>`), CTA `<section aria-labelledby="cta-h">` (`h2`); `<footer>` with `<nav aria-label="Footer">`.
- Hero h1: "Your notes," then `<br />`-free block span, then `<span className="block text-indigo-300">organised and connected.</span>` so the accessible text reads as one sentence "Your notes, organised and connected."
- Preview: `<figure role="img" aria-label="Preview of the Topics page">` replicating the mockup (window dots, sidebar of five sample topic names with the first highlighted, main pane with title, two sample paragraphs, two chips). All inner nodes are `aria-hidden`-equivalent via `role="img"` children-presentational; no links, buttons or inputs inside; sample text only (no user data, no network).
- Icons: inline SVGs, `aria-hidden="true"`, `focusable="false"`, copied from the mockup paths.
- Colour chips behind icons optional; keep solid `bg-white/5`.
- Navigation behaviour: global `Navigation` is not mounted for guests (see Approach).

## Feature Flag / Env
No new flag, no env vars. Reads existing flags via `useFeatureFlags()`: `topics.enabled`, `topics.sharing`, `social.sharedTopics`, `social.friends`, `notes.tasks`, `notes.richTextEditor`, `interview.enabled`, `interview.progressTracking`, `interview.learningPlan`. Tests must mock all groups used (missing groups should be handled with optional chaining to avoid crashes, like the signed-in code).
