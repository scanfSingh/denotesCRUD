# Signoff: seo-improvements

Generated: 2026-12-28T08:13:48Z
Branch: feature/seo-improvements

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | Every line in tasks.md is ticked. |
| 2 Spec conformance | pass | The split into `MockInterviewApp.tsx` follows the tasks.md note; only the component name differs from the old `page.tsx`. |
| 3 Acceptance criteria | pass | All 17 met. Changed existing tests follow the design; none skipped. |
| 4 Safety and hygiene | pass | No new data actions, env vars, secrets or `console.log`. JSON-LD takes static text and flags only. |
| 5 Jest | pass | 320 suites, 3721 tests. `origin/main`: 312 suites, 3673 tests. |
| 6 tsc and build | pass | Both exit 0. |

Also checked on a local production server with Chrome (no database, interview flags set at build time): guest and signed-in views of `/` and `/mock-interview`, no-JavaScript home, 375px width, soft navigation from home, robots, sitemap, head tags. Screenshots match mockup.html. A guest does not download the interview app.

## Acceptance Criteria
- [x] A1 server-rendered home - `app/page.tsx:28`, `app/components/home/HomeClient.tsx:19`
- [x] A2 only public pages indexable - `app/layout.tsx:28`
- [x] A3 canonical - `lib/seo/metadata.ts:24`
- [x] A4 titles - `app/page.tsx:9`
- [x] A5 share tags - `app/page.tsx:9` (image render not verified here, see below)
- [x] A6 sitemap - `app/sitemap.ts:11`
- [x] A7 robots - `app/robots.ts:10`
- [x] A8 home JSON-LD - `lib/seo/jsonld.ts:10`
- [x] A9 one h1 - `app/login/page.tsx:205`
- [x] A10 chat widget gated - `app/components/RagChatGate.tsx:13`
- [x] B1 guest landing page - `app/mock-interview/layout.tsx:28`
- [x] B2 landing metadata - `app/mock-interview/layout.tsx:13`
- [x] B3 flag-gated content - `app/components/mockInterview/landingContent.ts:40`
- [x] B4 FAQ JSON-LD - `app/mock-interview/layout.tsx:31`
- [x] B5 calls to action - `app/components/mockInterview/MockInterviewLanding.tsx:58`
- [x] B6 home links - `app/components/home/GuestHome.tsx:108`
- [x] B7 flag off - `app/sitemap.ts:11`, `app/mock-interview/layout.tsx:28`

## Known issues
None of these block signoff.

1. Report card claim can be wrong if admin flags and env differ. The landing page reads database flags (`landingContent.ts:40`), but sharing uses env flags (`lib/reportCard/enabled.ts:7`), where `interview.enabled` is off unless `NEXT_PUBLIC_FF_INTERVIEW=true`. If interviews are on only through /admin/flags, sharing returns "Disabled" while the page advertises it. `/u/<slug>` itself checks only the env `jobReady.reportCard` (default on). The mismatch predates this change. Check the production env var; fix separately by resolving `isReportCardEnabled` from database flags.
2. "You can end early and still get feedback" (`landingContent.ts:84`) holds only after at least one answer; with none there is no feedback (`app/interview-actions.ts:317`). The wording is from the approved mockup, so changing it is the owner's call.
3. `/opengraph-image` returned no response locally; its emoji appear to need a CDN this sandbox cannot reach (the server logged `fetch failed`). The file is unchanged. Check it after deploy. Its artwork and alt text still describe a note-taking app.
4. With the interview flag off, `/mock-interview` is noindex but still carries the mock interview share image.
