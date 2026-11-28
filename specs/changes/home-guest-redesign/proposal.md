# Proposal: home-guest-redesign

## Problem Statement
The signed-in home page was redesigned (change `home-signed-in-redesign`, merged). The signed-out (guest) page still has the old centred hero with a gradient wordmark, an "Organize, collaborate..." tagline, a "Connected" database-status pill, a "Demo" button, six generic feature cards (some overclaiming, e.g. "enterprise-grade security", "Rich Content ... images") and `text-slate-500` content text. It no longer matches the approved mockup `mockups/Guest.dc.html` or the signed-in page.

## Goals
- Rebuild the guest branch of `/` to match the approved mockup: page-local nav, two-column hero with a product preview, six-card feature section, CTA band, footer.
- Make every claim true to real capabilities and to the feature flags that gate them.
- Mono-theme safe (solid indigo, no gradient text/buttons), accessible, responsive.
- Remove guest-only code made unused (features array, old CTA, DB status pill and its effect, `text-slate-500`).

## Non-Goals
- No change to the signed-in experience, its components, data hooks or tests (other than moving the shared page wrapper and signed-in footer, behaviour unchanged).
- No new routes, no register route/mode, no change to `/login`, `app/layout.tsx` metadata/SEO, or the floating chat (stays hidden on `/`).
- No AI assistant mention anywhere on the page.
- No new feature flag, no new env vars, no data or server-action changes.

## Acceptance Criteria
- [ ] A guest (unauthenticated or session still loading) on `/` sees exactly one `h1` reading "Your notes, organised and connected." and the global `Navigation` is not rendered for guests (single nav, landmark "Main" containing the logo link, "Sign in" and "Get started").
- [ ] Nav "Sign in" and every other "Sign in" link, and every "Get started" link (nav, hero "Get started — it's free", CTA band, footer) point to `/login`. No link points to `/register`, `/signup` or any route that does not exist.
- [ ] Hero shows the subcopy "Write topics, link related ideas, track tasks and share with friends." and the sentence "Practise for interviews and see exactly what to revise next." only when `interview.enabled` is on.
- [ ] The hero preview is an element labelled "Preview of the Topics page" (`role="img"`), contains only sample content (Caching strategies etc.), and none of its children are exposed to assistive tech separately.
- [ ] A section headed "Everything for learning in one place" (h2) contains h3 cards, each with an `aria-hidden` icon: Topics & subjects, Linked ideas, Tasks, Share with friends, Mock interviews, Private by default.
- [ ] Mock interviews card renders only when `interview.enabled` is on; other cards follow the flags listed in design.md; "Private by default" always renders.
- [ ] Card copy matches the reviewed text in design.md (no claim of image uploads, enterprise security, editing by recipients, or assigning to non-friends).
- [ ] CTA band: h2 "Ready to bring your notes together?", text "Create a free account in under a minute.", and a "Get started" link.
- [ ] Footer shows the small logo with "denotes" and "Sign in" / "Get started" links.
- [ ] Guest page contains no gradient classes (`bg-gradient-*`, `bg-clip-text`, `text-transparent`) on text or buttons, no `text-slate-500`, no "Connected"/"Connection failed" status pill, no "Demo" link, no assistant wording.
- [ ] All links/buttons have a 44px tap target (`min-h-11`), the hero stacks to one column on phone (`flex-col` / `lg:flex-row`), and the feature grid is 1 column on phone, 2 at `sm`, 3 at `lg`.
- [ ] Signed-in users see the same page as before (Navigation, `SignedInHome`, signed-in footer links Tasks/Topics/Friends/Shared), and signed-in tests are unchanged and pass.
- [ ] `app/page.tsx` no longer contains the `features` array, the old guest hero, the old closing CTA, `testDatabaseConnection` use, or any `text-slate-500`.
- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` pass.

## Background
`app/page.tsx` ("use client") renders `<Navigation />` for everyone, a fixed decorative background, a guest hero (`status !== "authenticated"`) with a DB "Connected" pill driven by `testDatabaseConnection`, a "Get started" -> `/login` link and a "Demo" -> `/app-demo` link, a guest features section and CTA, and a footer whose links switch on auth state. Guests (and the SSR/loading state) are `status !== "authenticated"`; SEO metadata lives in `app/layout.tsx` and is untouched. `app/login/page.tsx` has an internal `isLogin` toggle (sign in / create account) but no query parameter or separate route selects register mode; there is no `app/register`. The signed-in decisions from `home-signed-in-redesign` apply: no assistant, floating chat hidden on `/` (`app/components/RagChatWidget.tsx`), solid indigo because `.mono` forces gradient stops to black, no `text-slate-500` content text, dark slate-950 page in all themes.
