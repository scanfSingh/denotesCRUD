# Tasks: merge-topics-view-modes

## Implementation Checklist
- [x] Add `lib/topics/mode.ts` with `TopicsMode`, `TOPICS_MODE_STORAGE_KEY`, `parseMode`, `resolveMode`, `buildTopicsHref`.
- [x] (Optional, pure move; SKIPPED by the developer to keep both views byte-for-byte as they were, no tree.ts and no tree tests) Add `lib/topics/tree.ts` with `buildTree`, `getTopicSubject`, `getBreadcrumb`, and use it in both views.
- [x] Remove `navigation.topicsView` from `lib/featureFlags.ts` and reword the `topics.viewPage` comment.
- [x] Move the body of `app/topics/page.tsx` to `app/topics/TopicsEditView.tsx`: drop `ProtectedRoute`/`Navigation`, accept controlled `searchQuery`, `activeSubjectFilter`, `selectedTopicId` and `initialAction`, and apply `topicId` via `getTopic` and `initialAction="new"` to open the create form once.
- [x] Move the body of `app/topics-view/page.tsx` to `app/topics/TopicsReadView.tsx`: drop wrappers, accept controlled props, apply `topicId` with select + `scrollToTopic`, add the "Edit" button calling `onRequestEdit(topicId)`.
- [x] Create `app/topics/TopicsModeToggle.tsx` (two `aria-pressed` buttons, "Read-only" / "Edit").
- [x] Create `app/topics/TopicsWorkspace.tsx`: `ProtectedRoute` + `Navigation`, mode resolution (URL > localStorage > "edit"; `action=new` forces edit; `viewPage` off forces edit), placeholder until resolved, toggle with `router.replace` + localStorage write in try/catch, lifted state, deep-link params.
- [x] Rewrite `app/topics/page.tsx` as a server component rendering `<Suspense><TopicsWorkspace/></Suspense>`; update `app/topics/layout.tsx` metadata.
- [x] Replace `app/topics-view/page.tsx` with a server `redirect()` shim (forward `topicId`; `/topics` when `topics.viewPage` is off) and delete `app/topics-view/layout.tsx`.
- [x] Remove the "View" link from `app/components/Navigation.tsx`.
- [x] Remove the "View" quick-action tile from `app/page.tsx`.
- [x] Update `app/mock-interview/ProgressPanel.tsx` link to `buildTopicsHref`.
- [x] Update `app/mock-interview/LearningPlanPanel.tsx` link to `buildTopicsHref`.
- [x] Update `app/components/InterviewProgressWidget.tsx` link to `buildTopicsHref`.
- [x] Remove `/topics-view` from `app/sitemap.ts`; fix the example URL in `app/admin/page.tsx`.
- [x] Update example URLs in `scripts/ingest-rag-content.js` and `RAG_CHAT_SETUP.md`.
- [x] Update `FEATURE_FLAGS.md` and `docs/LLD.md`.
- [x] Update the Layout list in `.claude/skills/denotes-project/SKILL.md` (topics modes, `/topics-view` redirect, `lib/topics/`).
- [x] Update existing tests whose expectations change: `ProgressPanel.test.tsx`, `LearningPlanPanel.test.tsx`, `InterviewProgressWidget.test.tsx` (new href), and `Navigation.test.tsx` (single Topics entry).
- [x] Add new tests per test.md.
- [ ] Run `npx tsc --noEmit`, `npm test`, `npm run build`.

## Notes
- Do the pure helper and flag changes first; the views move second; the workspace and page last, so the build stays green at each step.
- Do a straight move of the two page bodies first (no behaviour change), then add the controlled props. Do not "improve" either view while moving it.
- Do not unify subject-count semantics between the modes.
- `useSearchParams` requires the `<Suspense>` boundary in `page.tsx` or `next build` fails.
- Keep the `localStorage` access inside effects/handlers (SSR) and wrapped in try/catch.
- `jest.mock("next/navigation")` in tests needs `useRouter`, `usePathname`, `useSearchParams` and `redirect`.
- Specs under `specs/changes/` that mention `/topics-view` are historical; do not edit them.
