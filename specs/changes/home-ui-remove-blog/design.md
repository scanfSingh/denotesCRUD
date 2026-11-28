# Design: home-ui-remove-blog

## Approach
Two independent parts. (1) Delete the blog feature bottom-up so nothing dangles: remove the consumer (home page section, nav link), then routes/API, then actions/types, then flags, then docs. (2) Refine `app/page.tsx` in place, staying a client component (it already uses session hooks and state) and reusing existing Tailwind classes. No new dependencies and no new components are required; skeleton/empty-state/CTA are inline JSX in the same file to match current style.

Removing the blog also removes the only caller of `getPublishedBlogPosts`, so the home page stops making a public DB fetch on mount (only `testDatabaseConnection` remains).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| app/page.tsx | modify | Remove blog imports/state/`loadBlogPosts`/section; apply UI improvements (cards colour, a11y, skeleton, empty state, guest CTA) |
| app/components/Navigation.tsx | modify | Remove the blog link block (`navFlags.blog && featureFlags.blog.enabled`) |
| app/blog/page.tsx | delete | |
| app/blog/layout.tsx | delete | |
| app/blog/[id]/page.tsx | delete | |
| app/blog/[id]/layout.tsx | delete | |
| app/blog/[id]/opengraph-image.tsx | delete | |
| app/blog/write/page.tsx | delete | |
| app/blog/write/layout.tsx | delete | |
| app/api/blog/[id]/route.ts | delete | Remove now-empty `app/api/blog` dir |
| app/actions.ts | modify | Delete `BlogPost`, `BlogComment` interfaces and everything from the "BLOG POSTS" banner to EOF (blog CRUD + comments). Check afterwards for imports that became unused |
| lib/featureFlags.ts | modify | Remove `blog` group and `nav.blog`; reword RAG comment line mentioning blog content |
| lib/rag/loader.ts | modify | Comment only: drop "blog" wording |
| lib/rag/vectorStore.ts | modify | Comment only: drop "blog" wording |
| scripts/ingest-rag-content.js | modify | Usage example URL: replace `/blog` with another public page |
| app/admin/page.tsx | modify | Placeholder text: replace `/blog` example URL |
| RAG_CHAT_SETUP.md | modify | Replace blog mentions/example URLs |
| docs/LLD.md | modify | Remove blog from pages list, API list, collections (`blogs`, `blogComments`), ingest description |
| .claude/skills/denotes-project/SKILL.md | modify | Remove blog from layout page/API lists |
| lib/__tests__/featureFlags.test.ts | modify | Add assertion that `featureFlags` has no `blog` key (regression) |
| app/__tests__/home-page.test.tsx | add | Home page tests (see test.md) |

## Data Model
No schema change. The `blogs` and `blogComments` collections become unused. Existing documents are left in place (optional manual cleanup by an operator; mention in docs/LLD.md note, not automated).

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| createBlogPost, getPublishedBlogPosts, getUserBlogPosts, getBlogPost, updateBlogPost, deleteBlogPost, getBlogComments, addBlogComment | n/a | n/a | REMOVED |
| GET /api/blog/[id] | n/a | n/a | REMOVED (404) |
| No new actions or routes | | | |

## UI
`app/page.tsx` (stays `"use client"`):
- Delete blog section; keep guest hero, AI showcase, features grid, footer.
- Features: apply `feature.text` on the icon wrapper (replace `feature.text || "text-blue-400"` ignoring-by-data inconsistency by giving each feature a distinct text colour matching its `color`).
- Guest CTA band after the features grid: heading, one-line text, `Link` to `/login` ("Get started"), consistent with hero button classes.
- Topic card: `div` gets `role="button"`, `tabIndex={0}`, `aria-expanded={isSelected}`, `onKeyDown` for Enter/Space (preventDefault on Space), `focus-visible:ring-2 focus-visible:ring-blue-500`.
- Shared feed loading: 3 skeleton cards (`animate-pulse motion-reduce:animate-none`) when `loadingShared`. Empty state when `!loadingShared && allSharedTopics.length === 0` with link to `/shared-topics`. (Check the existing feed code first and reuse any existing empty state rather than duplicating.)
- Connection badge: add `role="status"`.
- Remove unused variables after edits (`index` param in `renderTopicCard` if unused).
- Server vs client: unchanged (client), since it relies on `useSession`, state and effects.

## Feature Flag / Env
Removed: `NEXT_PUBLIC_FF_BLOG`, `NEXT_PUBLIC_FF_NAV_BLOG` (neither is documented in FEATURE_FLAGS.md; no `.env*` file in the repo references them). Operators should delete these from Vercel/hosting env if set. No new flags or env vars. The flag overrides in MongoDB (`lib/featureFlagOverrides.ts`) are generic; verify no stored override key `blog` is required by code (stale DB keys are ignored).
