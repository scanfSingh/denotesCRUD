# Proposal: home-ui-remove-blog

## Problem Statement
The home screen (`app/page.tsx`, a ~760-line client component) has visual inconsistencies and accessibility gaps, and it carries a "Latest posts" blog section. The blog feature (pages, API route, server actions, flags, nav link) is no longer wanted and must be removed completely without leaving dangling references.

## Goals
- Polish the home screen UI (guest landing and signed-in dashboard) while keeping the existing dark slate/blue Tailwind styling.
- Remove the blog feature end to end (UI, routes, actions, types, flags, nav link, docs).
- Build, `tsc` and the Jest suite still pass.

## Non-Goals
- No redesign of the 3-column signed-in layout, the Navigation component, or the theme system.
- No new features, pages, server actions or feature flags.
- No deletion of existing `blogs` / `blogComments` data in MongoDB (a manual optional ops step; documented only).
- No changes to RAG behaviour. Only doc/comment examples that mention blog URLs are reworded.

## Defaults chosen (no user-only blocker)
"Enhance the UI" is open-ended, so these concrete improvements are in scope:
1. Remove the Blog section and its loading/skeleton state from the home page.
2. Fix the guest feature cards: the per-feature `text` colour is ignored (most cards hardcode blue). Each card icon should use its own colour; the icon wrapper uses its gradient/bg consistently.
3. Add a closing call-to-action band for guests (below the features grid, above the footer) in place of the vacated blog area.
4. Signed-in shared topic cards become keyboard accessible (`role="button"`, `tabIndex=0`, Enter/Space toggle, `aria-expanded`) with `focus-visible` rings.
5. Signed-in shared feed: loading skeleton cards while `loadingShared`, and a clear empty state with a link to `/friends` or `/shared-topics` when there is nothing shared.
6. Quick actions and CTAs get `focus-visible` styles; decorative animations/transitions respect `motion-reduce`.
7. Connection badge gets `role="status"` / `aria-live="polite"`.
8. Remove the unused `getInitials`/dead state left over after blog removal; drop the unused `index` param where applicable.

## Acceptance Criteria
- [ ] The home page no longer renders any "Blog" / "Latest posts" section and no longer imports or calls `getPublishedBlogPosts`, `BlogPost`, or holds blog state.
- [ ] Visiting `/blog`, `/blog/<id>`, `/blog/write` returns a 404 (the routes no longer exist), and `/api/blog/<id>` returns 404.
- [ ] No "Blog" link appears in the navigation (desktop and mobile) for any user.
- [ ] `app/actions.ts` no longer exports `BlogPost`, `BlogComment`, `createBlogPost`, `getPublishedBlogPosts`, `getUserBlogPosts`, `getBlogPost`, `updateBlogPost`, `deleteBlogPost`, `getBlogComments`, `addBlogComment`.
- [ ] `lib/featureFlags.ts` has no `blog` group and no `nav.blog` entry; `NEXT_PUBLIC_FF_BLOG` and `NEXT_PUBLIC_FF_NAV_BLOG` are not referenced anywhere in the repo.
- [ ] `grep -ri blog` over source, docs and scripts (excluding `specs/`, `node_modules`, `.next`, `.git`) finds no feature references (example URLs and prose in RAG docs/scripts/comments are reworded to non-blog examples).
- [ ] Each guest feature card shows its icon in its own accent colour (not all blue).
- [ ] Guests see a closing CTA section with a "Get started" link to `/login`.
- [ ] Signed-in topic cards toggle expand/collapse via Enter and Space, expose `aria-expanded`, and show a visible focus ring.
- [ ] While shared topics load, skeleton placeholders render; when loaded with none, an empty-state message with a link renders.
- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` all pass.

## Background
- `app/page.tsx` is a client component using `useSession`, `getSharedTopics`, `getPublishedBlogPosts`, `useFeatureFlags`. Blog section is under the `{/* Blog */}` comment, with a loading skeleton and a cards grid linking to `/blog/<id>`.
- Blog footprint found: `app/blog/{page,layout}.tsx`, `app/blog/[id]/{page,layout}.tsx` + `opengraph-image.tsx`, `app/blog/write/{page,layout}.tsx`, `app/api/blog/[id]/route.ts`, blog types and actions at `app/actions.ts` (interfaces near line 67-95; actions from the "BLOG POSTS" banner ~line 2961 to end of file), `lib/featureFlags.ts` (`blog` group and `nav.blog`), `app/components/Navigation.tsx` (blog link), plus text mentions in `RAG_CHAT_SETUP.md`, `docs/LLD.md`, `scripts/ingest-rag-content.js`, `lib/rag/loader.ts`, `lib/rag/vectorStore.ts`, `app/admin/page.tsx` (placeholder URL), and `.claude/skills/denotes-project/SKILL.md`.
- No existing tests reference blog. `FEATURE_FLAGS.md` has no blog mention.
