# Proposal: seo-improvements

## Problem Statement
denotes (https://denotes.co.in) is poorly set up for search. Public pages send crawlers little or no content, private pages are advertised for indexing, and there is no public page about mock interviews. The owner wants denotes to show up for "mock interview" and related searches ("AI mock interview", "free mock interview practice", "mock interview online").

Ranking cannot be promised. It depends on Google (and other engines), competition, links and time. This change only makes the pages eligible to be indexed and well optimised for those queries.

## Goals
- A public, crawlable, logged-out mock interview landing page at `/mock-interview`.
- The existing home landing page is present in the server-rendered HTML.
- Indexing is opt-in: only `/` and `/mock-interview` are indexable. Everything else is noindex.
- Correct per-route titles, descriptions, canonicals, Open Graph/Twitter cards, sitemap, robots and JSON-LD.
- Lighter client JavaScript on public pages.

## Non-Goals
- Promising or measuring rankings; paid ads; backlink or content marketing; blog.
- Indexing any user content (`/u/<slug>`, shared topics, invites, notes, topics).
- A redesign of home, login or the signed-in app.
- Returning the user to `/mock-interview` after sign-in. Login sends everyone to `/` today; a callback URL needs open-redirect care and is a separate change.
- Making pages statically cached. The root layout stays `force-dynamic` (database feature flags).
- New env vars, new feature flags, i18n.

## Release split
- **Part A (no design change, can ship alone):** metadata, robots, sitemap, JSON-LD, server-rendered home, login heading tag, JS weight.
- **Part B (visible, needs the owner's approval of `mockup.html` first):** the `/mock-interview` public landing page, its share image, links to it from home, its sitemap entry and FAQ markup.

## Acceptance Criteria

### Part A
- [ ] A1. The server-rendered HTML of `/` for a logged-out request contains the landing page text and exactly one `h1`, without running JavaScript. A signed-in user sees the same signed-in home as before and never sees the landing page flash.
- [ ] A2. Only `/` is indexable after Part A. Every other route (login, forgot/reset password, invite, `/u/<slug>`, admin, and all signed-in pages) is noindex.
- [ ] A3. `/` has a canonical of `https://denotes.co.in`; no other page inherits that canonical.
- [ ] A4. `/` has a job-preparation title and description. It mentions mock interviews only when `interview.enabled` is on. Page titles never repeat the site name (no "| denotes | denotes").
- [ ] A5. `/` has Open Graph and Twitter tags whose image URL resolves (no reference to the missing `/og-image.png` anywhere in the app or manifest).
- [ ] A6. `/sitemap.xml` lists no private, signed-in or login URL. After Part A it lists only the home page.
- [ ] A7. `/robots.txt` disallows `/api/` and the password pages only, does not block `/`, `/mock-interview`, `/_next/` or any noindex page that was previously in the sitemap, and names the sitemap.
- [ ] A8. The home page carries JSON-LD for `WebSite`, `Organization` and `SoftwareApplication`, with no ratings, reviews or claims about features that are switched off. Signed-in pages carry no JSON-LD.
- [ ] A9. `/login`, `/forgot-password` and `/reset-password` have exactly one `h1` each and look unchanged.
- [ ] A10. A logged-out visitor's browser does not download the AI chat widget or its sanitiser. A signed-in user with `ragChat.enabled` still gets the widget.

### Part B
- [ ] B1. With `interview.enabled` on, a logged-out visit to `/mock-interview` returns a server-rendered landing page (HTTP 200, no redirect) matching the approved mockup. A signed-in user gets the interview app exactly as before, including `?tab=` and `?role=&skills=` links.
- [ ] B2. The landing page has title "Free AI Mock Interview Practice Online | denotes", one `h1` "Free AI mock interview practice online", a meta description, canonical `https://denotes.co.in/mock-interview`, Open Graph/Twitter tags with its own image, and is indexable.
- [ ] B3. It explains how it works, the setup choices (round types, difficulty, length), the feedback and report card, and an FAQ. A section or claim appears only when the flag for that feature is on.
- [ ] B4. It has `FAQPage` JSON-LD whose questions and answers are exactly the visible FAQ.
- [ ] B5. Every call to action leads to `/login`, and there is a link back to `/`.
- [ ] B6. With `interview.enabled` on, the logged-out home page links to `/mock-interview` from the header, a section and the footer. With it off there are no such links.
- [ ] B7. `/sitemap.xml` includes `/mock-interview` only when `interview.enabled` is on. With it off, a logged-out visit behaves as today (sent to `/login`) and the page is noindex.

## Background: audit
Audit is from the code. The live site could not be fetched (this session's network policy rejects `denotes.co.in`), so redirects, response headers and the live flag values are unverified.

1. **Home renders only a spinner on the server.** `app/page.tsx` is a client component that returns `AuthLoader` while `useSession` is `loading`, which is always the case during server rendering. The good landing page in `app/components/home/GuestHome.tsx` is not in the HTML.
2. **`/mock-interview` has nothing public.** It is wrapped in `ProtectedRoute`: a spinner, then a client redirect to `/login`. It has no `layout.tsx`, so no title of its own.
3. **Every page claims to be the home page.** `app/layout.tsx` sets `alternates.canonical` to the site root and pages without an override inherit it.
4. **Everything is indexable by default** (`robots: index` in the root layout). `/crud`, `/topics`, `/audio-notes`, `/friends` do not override it.
5. **The sitemap lists private pages** (`/crud`, `/topics`, `/audio-notes`, `/friends`, `/profile`) plus `/login`, with `lastModified` set to the current time on every request.
6. **Broken image reference.** `/og-image.png` does not exist in `public/`, but is used by Twitter tags, JSON-LD `screenshot` and `public/manifest.json`.
7. **Page-level `openGraph` replaces the root one** (shallow merge), dropping `siteName`, `type` and possibly the image.
8. **Doubled titles** on `/u/<slug>` and a second brand name on `/invite/<token>`, because both already include it under the root `%s | denotes` template.
9. **JSON-LD** is a single `WebApplication` on every page, describing a note-taking app (voice transcription, AI summaries), not job preparation.
10. **Headings.** `/login`, `/forgot-password`, `/reset-password` use `h2` as the top heading.
11. **Weight.** `app/providers.tsx` imports `RagChatWidget` statically on every page; it pulls in `lib/security/sanitizeHtml.ts` and so `sanitize-html`, for visitors who can never see it.
12. **Already fine:** `/u/<slug>`, `/invite/<token>`, `/profile`, `/job-match` are noindex; `/shared-topics` and `/topics-view` are redirects; public pages use inline SVG (no raster images needing alt text); the font uses `next/font` with `swap`.

## Privacy decision
`/u/<slug>` report cards stay noindex and out of the sitemap. They are opt-in share links that carry a person's name and interview scores; sharing a link is not consent to appear in search results. Link previews still work. Shared topics and invites are private and stay noindex. No indexable page reads any user data.

## Owner-only follow-ups (no code here)
1. Verify `denotes.co.in` in Google Search Console (a Domain property via DNS TXT record needs no code), submit `https://denotes.co.in/sitemap.xml`, and request indexing for `/` and `/mock-interview`. Optionally the same in Bing Webmaster Tools.
2. Confirm in production that `interview.enabled` is on (and decide on `interview.roundsPractice`, off by default), or the page or round types will not appear.
3. Confirm that `http`, `www.denotes.co.in` and `denotes-crud.vercel.app` redirect to `https://denotes.co.in` (Vercel domain settings).
4. In Search Console, use Removals if private URLs are already indexed.
5. Check the deployed `/`, `/mock-interview`, `/robots.txt`, `/sitemap.xml` with URL Inspection and the Rich Results Test.
6. Links from other sites and useful content matter for ranking; results take weeks or longer.
