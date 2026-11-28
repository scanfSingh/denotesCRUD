# Tasks: home-ui-remove-blog

## Implementation Checklist
### Blog removal
- [x] Remove the blog nav link block from `app/components/Navigation.tsx`
- [x] Remove blog import, state, `loadBlogPosts` call and the `{/* Blog */}` section from `app/page.tsx`
- [x] Delete `app/blog/` (all pages, layouts, `[id]/opengraph-image.tsx`, `write/`)
- [x] Delete `app/api/blog/` directory
- [x] Remove `BlogPost` and `BlogComment` interfaces from `app/actions.ts`
- [x] Remove blog posts + blog comments server actions (from "BLOG POSTS" banner to end of `app/actions.ts`) and any imports left unused
- [x] Remove `blog` group and `nav.blog` flag from `lib/featureFlags.ts` (and blog wording in its RAG comment)
- [x] Reword blog mentions in `lib/rag/loader.ts`, `lib/rag/vectorStore.ts`, `scripts/ingest-rag-content.js`, `app/admin/page.tsx`
- [x] Update docs: `RAG_CHAT_SETUP.md`, `docs/LLD.md`, `.claude/skills/denotes-project/SKILL.md`
- [x] Run `grep -rIi blog` (excluding specs, node_modules, .next, .git, package-lock) and confirm zero feature references
### Home UI
- [x] Give each guest feature card its own icon accent colour
- [x] Add guest closing CTA section linking to `/login`
- [x] Make topic cards keyboard accessible (role, tabIndex, Enter/Space, aria-expanded, focus ring)
- [x] Add shared-feed loading skeletons and empty state
- [x] Add `role="status"` to connection badge; `motion-reduce` on pulses; focus-visible on quick actions/links
- [x] Clean up dead variables/imports in `app/page.tsx`
### Tests
- [x] Add `app/__tests__/home-page.test.tsx` per test.md
- [x] Add no-`blog` regression assertions to `lib/__tests__/featureFlags.test.ts`
- [x] Run `npx tsc --noEmit` (scoped Jest run by dev; full `npm test` and `npm run build` are the reviewer gates)

## Notes
- Remove consumers (home page, nav) before deleting actions/routes so `tsc` errors guide any missed reference.
- `app/actions.ts` is large; blog actions are the final block of the file, but verify there is no non-blog code after the blog comments block before truncating.
- Do not touch `specs/changes/*` of other changes.
- `.next/` may hold stale blog route types; run `npm run build` (or delete `.next`) if `tsc` complains about missing blog routes.
