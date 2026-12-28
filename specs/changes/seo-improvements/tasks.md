# Tasks: seo-improvements

## Implementation Checklist

### Part A (no visible design change; can ship alone)
- [x] A-1 `lib/seo/site.ts` and `lib/seo/metadata.ts`
- [x] A-2 `lib/seo/jsonld.ts` with `siteGraph(flags)`
- [x] A-3 `app/components/JsonLd.tsx`; move the sink allowlist test and SECURITY_NOTES.md
- [x] A-4 Root layout: noindex default, remove canonical, keywords, Twitter handle, image path, JSON-LD
- [x] A-5 Move home body to `app/components/home/HomeClient.tsx` with `guestOnServer`
- [x] A-6 `app/page.tsx`: server component, `generateMetadata`, JSON-LD
- [x] A-7 `app/sitemap.ts`
- [x] A-8 `app/robots.ts`
- [x] A-9 Remove `screenshots` from `public/manifest.json`
- [x] A-10 Fix `/u/[slug]` and `/invite/[token]` titles
- [x] A-11 Remove partial `openGraph` blocks from the five layouts
- [x] A-12 `h2` to `h1` on login, forgot password, reset password
- [x] A-13 Lazy, gated chat widget; record `npm run build` First Load JS for `/` before and after (route table: / 22.2 kB / 144 kB to 22.3 kB / 144 kB, which omits layout chunks; scripts served to a guest on /: 696 kB to 508 kB, gzip 216 kB to 148 kB)
- [x] A-14 Tests for Part A

### Part B (only after the owner approves `mockup.html`)
- [x] B-1 `landingContent.ts` (flag-gated copy and FAQ)
- [x] B-2 `MockInterviewLanding.tsx`
- [x] B-3 `faqPage(items)` in `lib/seo/jsonld.ts`
- [x] B-4 `app/mock-interview/layout.tsx` with metadata
- [x] B-5 `app/mock-interview/opengraph-image.tsx`
- [x] B-6 Home header, section and footer links in `GuestHome.tsx`
- [x] B-7 Add `/mock-interview` to the sitemap
- [x] B-8 Tests for Part B
- [x] B-9 Note the public page in MOCK_INTERVIEW_SETUP.md

## Notes
- Do not start Part B without mockup approval.
- After Part A alone, `/mock-interview` is noindex (root default). Part B turns it on.
- `generateMetadata` and layouts must use `getAllFeatureFlags()` (database values), not the static `featureFlags`.
- GuestHome tests require every link to keep the `min-h-11` class and CTAs named "Get started"/"Sign in" to point to `/login`; the new links must not use those names.
- Check on the running app that a logged-out `/mock-interview` does not download the interview app's chunk. If it does, load the page body with `next/dynamic`. (Checked: it did, so the app moved to `app/mock-interview/MockInterviewApp.tsx` and `page.tsx` loads it with `next/dynamic`; page tests import the new file.)
- Copy must not promise jobs, rankings or unlimited use.
