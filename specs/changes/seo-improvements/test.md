# Test Plan: seo-improvements

Mock `@/lib/auth`, `@/app/feature-flags-actions`, `@/lib/mongodb`, `next/font/google`, `next/og`. No network.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| A1 | Home in server HTML | `renderToString(<HomeClient guestOnServer />)` with loading session has one `h1` and landing text; signed-in server render passes `guestOnServer=false` and shows the loader | app/__tests__/home-page.test.tsx | next-auth/react, auth, flags |
| A2 | Only `/` indexable | root metadata is noindex; home metadata is index; no other route file sets `index: true` | app/__tests__/seo-metadata.test.ts | fonts, flags |
| A3 | Canonical | home canonical is the site root; root metadata has no canonical | app/__tests__/seo-metadata.test.ts | same |
| A4 | Titles | interview on/off wording; report card title is `absolute`; invite title has no brand | app/__tests__/seo-metadata.test.ts, existing u and invite tests | flags, store |
| A5 | Share image | home OG and Twitter image is `/opengraph-image`; no `og-image.png` in app/, public/manifest.json | app/__tests__/seo-metadata.test.ts | flags |
| A6 | Sitemap | exactly the root URL; no private paths | app/__tests__/sitemap.test.ts | flags |
| A7 | Robots | exact allow/disallow list and sitemap URL | app/__tests__/robots.test.ts | none |
| A8 | Home JSON-LD | three types, parses, `<` escaped, no rating/review, interview wording follows the flag; root layout has no ld+json | lib/__tests__/seo-jsonld.test.ts, app/__tests__/layout-jsonld.test.tsx | flags |
| A9 | One `h1` | `getAllByRole("heading",{level:1})` has length 1 on each | app/__tests__/public-headings.test.tsx | next-auth/react, navigation, actions |
| A10 | Chat widget gated | gate renders nothing for guests or flag off, the widget when signed in and on | app/components/__tests__/RagChatGate.test.tsx | next-auth/react, next/dynamic |
| B1 | Guest vs signed in | layout returns landing for guests, `children` when signed in | app/mock-interview/__tests__/layout.test.tsx | auth, flags |
| B2 | Metadata | exact title, canonical, index, image | app/mock-interview/__tests__/layout.test.tsx | auth, flags |
| B3 | Flag-gated content | each gated section absent with its flag off; one `h1` | app/components/__tests__/MockInterviewLanding.test.tsx | flags passed as props |
| B4 | FAQ JSON-LD | entries equal the visible FAQ, in every flag combination tested | app/components/__tests__/MockInterviewLanding.test.tsx | none |
| B5 | CTAs | CTA links go to `/login`; home link exists | app/components/__tests__/MockInterviewLanding.test.tsx | none |
| B6 | Home links | three links with flag on, none with it off | app/components/home/__tests__/GuestHome.seo.test.tsx | flags provider |
| B7 | Flag off | sitemap omits the page; layout renders `children`; metadata noindex | app/__tests__/sitemap.test.ts, app/mock-interview/__tests__/layout.test.tsx | auth, flags |

## Notes
Not unit-testable; the reviewer records these as gaps or checks them on the running app.
- A10: that the chunk is not downloaded (check the network tab or build output).
- B1: visual match with `mockup.html`, mobile layout, HTTP status.
- A1: real no-JavaScript response (`curl` the local server).
- Core Web Vitals, indexing and rankings: only measurable after deployment.
