# Design: seo-improvements

## Approach
**Indexing is opt-in.** The root metadata becomes `robots: { index: false, follow: true }` with no canonical. `/` and `/mock-interview` opt in through one helper, `lib/seo/metadata.ts`, that always returns a complete title, description, canonical, robots, Open Graph and Twitter block (so shallow merging cannot drop fields). Noindex pages are not disallowed in `robots.txt`, because a crawler must fetch a page to see its noindex.

**Home (A1).** `app/page.tsx` becomes a server component: it reads the session with `auth()` (errors count as logged out), and renders `HomeClient` (today's page body, moved) with `guestOnServer`. While `useSession` is `loading`, `HomeClient` shows `GuestHome` if `guestOnServer`, else `AuthLoader`. Without the prop it behaves as today, so existing tests keep their meaning. This is scoped to `/`; passing a session to `SessionProvider` would change every page.

**`/mock-interview` (B1). Recommendation: serve the public view at this URL**, not at a second route such as `/mock-interview-practice`. It matches the search term, keeps one URL for links and authority, and avoids two pages competing. The branch lives in a new server `app/mock-interview/layout.tsx` (same pattern as `app/job-match/layout.tsx`): logged out and `interview.enabled` renders `<MockInterviewLanding/>` in place of `children`; otherwise `children`. `page.tsx` and its tests are untouched. A visitor with an expired session sees the landing page and signs in from there.

The alternative (separate route) is less code risk but splits the URL; use it only if the owner wants `/mock-interview` to stay app-only.

**JSON-LD.** A small server component `app/components/JsonLd.tsx` becomes the only raw-HTML sink for JSON-LD (same `<` escaping). Builders in `lib/seo/jsonld.ts` take static text and booleans from flags only, never user data. The root layout's `<script>` and `jsonLd` constant are removed.

Expectations: Google shows FAQ rich results only for a few authoritative sites, and software app rich results need genuine ratings, which we do not have and must not invent. The markup describes the pages; do not expect a visual change in results.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/seo/site.ts | new | `SITE_URL` (`https://denotes.co.in`), name, default description |
| lib/seo/metadata.ts | new | `publicPageMetadata({ title, description, path, image })` |
| lib/seo/jsonld.ts | new | `siteGraph(flags)`, `faqPage(items)` |
| app/components/JsonLd.tsx | new | escaped `application/ld+json` script |
| app/layout.tsx | modify | noindex default; remove canonical, `keywords`, `twitter.creator` handle (unverified), `/og-image.png`, JSON-LD |
| app/page.tsx | modify | server component with `generateMetadata` |
| app/components/home/HomeClient.tsx | new | moved body of `app/page.tsx` |
| app/robots.ts | modify | see A7 |
| app/sitemap.ts | modify | `dynamic = "force-dynamic"`, flags via `getAllFeatureFlags()`, no `lastModified: new Date()` |
| public/manifest.json | modify | drop the `screenshots` entry |
| app/u/[slug]/page.tsx | modify | `title: { absolute: ... }`; stays noindex |
| app/invite/[token]/page.tsx | modify | title "Invitation" |
| app/friends/layout.tsx, app/topics/layout.tsx, app/crud/layout.tsx, app/audio-notes/layout.tsx, app/login/layout.tsx | modify | drop partial `openGraph` blocks (noindex inherited) |
| app/login/page.tsx, app/forgot-password/page.tsx, app/reset-password/page.tsx | modify | top `h2` to `h1`, same classes |
| app/providers.tsx | modify | load `RagChatWidget` with `next/dynamic` (`ssr: false`) through a gate that renders it only when authenticated and `ragChat.enabled` |
| app/mock-interview/layout.tsx | new (B) | guest branch and `generateMetadata` |
| app/mock-interview/opengraph-image.tsx | new (B) | keyword share card |
| app/components/mockInterview/MockInterviewLanding.tsx | new (B) | server component, no hooks |
| app/components/mockInterview/landingContent.ts | new (B) | flag-gated copy and FAQ |
| app/components/home/GuestHome.tsx | modify (B) | three links and one section |
| lib/security/__tests__/noRawHtmlSinks.test.ts | modify | allowlist moves to `app/components/JsonLd.tsx` |
| app/__tests__/layout-jsonld.test.tsx | replace | |
| app/__tests__/sitemap.test.ts | modify | `/crud` is no longer listed; mock flags |
| app/__tests__/home-page.test.tsx | modify | import `HomeClient` |
| SECURITY_NOTES.md | modify | new sink location |

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `/`, `/mock-interview` (server render) | optional, only to pick the view | session cookie | HTML |
| `/sitemap.xml`, `/robots.txt` | no | none | public URL list and rules |

No new actions or API routes. Interview actions and APIs keep their own session checks.

## UI
See `mockup.html` (Part B only). The landing page reuses the `GuestHome` look (slate-950, indigo, `data-guest-home`, 44px targets, visible focus, `<header>/<main>/<footer>`, one `h1`), is a server component with a native `<details>` FAQ, inline SVG only (`aria-hidden`), and no images or web requests of its own.

### Content gating
| Content | Shown when |
| ------- | ---------- |
| Page at all | `interview.enabled` |
| Four round types, Practice vs Real, retry, adaptive difficulty | `interview.roundsPractice` |
| Webcam self-view and spoken questions | `interview.video` |
| Per-answer scores and progress | `interview.progressTracking` |
| Learning plan | `interview.learningPlan` |
| "Job ready" verdict | progressTracking and `interview.jobReadyVerdict` |
| Shareable report card | verdict and `jobReady.reportCard` |

Always true (from `app/api/interview/start/route.ts` and `lib/aiLimits/config.ts`): resume required (PDF or DOCX, 5 MB), difficulty easy/medium/hard, 30/60/90 minutes, feedback with score out of 10, strengths and improvements, daily AI limit. Use the constants (`JOB_READY_THRESHOLD`, `JOB_READY_WINDOW`, `ROUNDS`) instead of retyping them.

## Feature Flag / Env
No new flag or env var. Deliberate exception to the "every feature gets a flag" convention: Part B is gated by the existing `interview.enabled`, and Part A is metadata.
