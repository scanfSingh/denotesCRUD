# Test Plan: home-ui-remove-blog

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Home page has no blog section / no blog fetch | Render guest home; `queryByText(/latest posts/i)` and `queryByRole("link", {name: /blog/i})` are null; mocked `@/app/actions` has no `getPublishedBlogPosts` and render still succeeds | app/__tests__/home-page.test.tsx | `next-auth/react` (useSession), `@/app/actions` (testDatabaseConnection, getSharedTopics), `FeatureFlagsProvider` hook, `RagChatMainStage`, `Navigation` |
| 2 | /blog routes and /api/blog 404 | Assert files do not exist: `fs.existsSync` false for `app/blog` and `app/api/blog` | app/__tests__/blog-removed.test.ts | none (fs) |
| 3 | No Blog nav link | Render `Navigation` with flags; no link named "Blog" | app/components/__tests__/Navigation.test.tsx | `next-auth/react`, `next/navigation`, `@/app/actions`, FeatureFlagsProvider |
| 4 | Blog actions/types removed from actions.ts | `import * as actions from "@/app/actions"` has no keys matching /blog/i (mock `@/lib/mongodb`, `@/lib/auth`) | app/__tests__/blog-removed.test.ts | `@/lib/mongodb`, `@/lib/auth`, `@/lib/rag/ingest` |
| 5 | Flags removed | `featureFlags` has no `blog` key; `featureFlags.nav` has no `blog` key | lib/__tests__/featureFlags.test.ts | none |
| 6 | No repo references to blog flags/env | Scan source files (excluding specs, node_modules, .next) for `FF_BLOG`, `FF_NAV_BLOG`, `/api/blog`, `/blog/` and expect none | app/__tests__/blog-removed.test.ts | fs |
| 7 | Feature cards use own accent colours | Render guest home; the icon wrappers for at least two features have different `text-*` classes | app/__tests__/home-page.test.tsx | as #1 |
| 8 | Guest CTA to /login | Guest home contains a link "Get started" with href `/login` inside the closing CTA (`getAllByRole("link", {name: /get started/i})` length >= 2) | app/__tests__/home-page.test.tsx | as #1 |
| 9 | Topic cards keyboard accessible | Authenticated with mocked shared topics: card `getByRole("button", {name: /topic title/i})` has `aria-expanded="false"`; Enter then toggles to "true"; Space toggles back | app/__tests__/home-page.test.tsx | as #1 + `getSharedTopics` resolving fixture |
| 10 | Skeleton + empty state | While `getSharedTopics` is pending, skeleton placeholders (`data-testid="shared-skeleton"`) present; after resolving `[]`, empty-state text and link to `/shared-topics` present | app/__tests__/home-page.test.tsx | as #1 |
| 11 | tsc, jest, build pass | Run by reviewer: `npx tsc --noEmit`, `npm test`, `npm run build` | n/a | n/a |

## Notes
- Criterion 11 and the visual quality of the polish (spacing, colours, focus-ring appearance, motion-reduce behaviour) cannot be meaningfully unit-tested; the reviewer records them as explicit gaps and verifies by code reading/build.
- Criterion 3: if a Navigation test would need heavy mocking, the dev may instead assert via source scan in blog-removed.test.ts; record the choice in tasks.md.
- Doc-reference removal (SKILL.md, LLD.md, RAG_CHAT_SETUP.md) is covered by the grep scan in #6 where practical, otherwise by reviewer inspection.
- Tests that read the filesystem must use paths relative to `process.cwd()`.
