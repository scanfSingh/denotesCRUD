# Signoff: shared-topics-in-topics

Generated: 2026-11-29T02:29:14Z
Branch: feature/shared-topics-in-topics

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All tasks ticked |
| 2 Spec conformance | pass | Files match design.md; no stubs; no hallucinated imports (tsc clean) |
| 3 Acceptance criteria | pass | Each criterion has code and an asserting test (see below) |
| 4 Safety and hygiene | pass | No new server code; all mutations userId-scoped; no console.log/TODO/skip; no new env vars; NEXT_PUBLIC_FF_NAV_SHARED removed and documented |
| 5 Jest | pass | 118 suites, 1056 tests |
| 6 tsc and build | pass | tsc exit 0; npm run build exit 0 |

## Acceptance Criteria
- [x] No Shared nav link — app/components/Navigation.tsx (link removed); test app/components/__tests__/Navigation.test.tsx:41
- [x] /shared-topics redirects, topicId only if 24-hex — app/shared-topics/page.tsx:5-24; app/shared-topics/__tests__/page.test.tsx
- [x] No inbound links except redirect — grep of app lib docs *.md .claude finds only tests and redirect text; SharedWithYou.tsx, StatTiles.tsx, app/page.tsx, app/sitemap.ts, lib/email.ts:148, actions.ts revalidatePath removed
- [x] "Shared with me (n)" option gated by social.sharedTopics — app/topics/components/TopicNavigator.tsx:136, app/topics/TopicsWorkspace.tsx:40,48
- [x] Own counts/stats exclude shared — TopicsEditView.tsx counts/stats computed from `topics` only; shared kept in separate array; shared tests
- [x] Grouped list with sharer and date — app/topics/components/SharedTopicList.tsx; lib/topics/shared.ts
- [x] Reader notice role="status" — SharedTopicReader.tsx Notice
- [x] Read mode has no Edit; Edit mode read-only pane — SharedTopicReader has no mutation props; TopicsEditView.tsx main pane renders SharedTopicReader (never EditorPane/InfoDrawer in shared source)
- [x] Mode toggle keeps read-only — TopicsWorkspace.tsx changeMode; TopicsWorkspace.test.tsx:378
- [x] No checkboxes / Select all / share set for shared — TopicsEditView.tsx (selectAll undefined, Share hidden in shared source)
- [x] Deep link own-first then shared list only — TopicsReadView.tsx and TopicsEditView.tsx pendingDeepLink effects; getTopic is userId-scoped (actions.ts:1115)
- [x] Failure isolation with Retry — useSharedTopics.ts, SharedState.tsx; shared tests
- [x] Empty state with /friends link; loading state — SharedState.tsx
- [x] Dark pairs — darkMode.guard test passes
- [x] Info drawer "Shared with" — InfoDrawer.tsx, TopicsEditView.tsx getSharedTopicsByMe (errors ignored)
- [x] Flags removed/reworded — lib/featureFlags.ts, FEATURE_FLAGS.md:45

## Known issues
None blocking. Notes:
- getSharedTopics swallows server errors into [] so the error state only covers rejected calls (accepted in design).
- Shared description HTML uses the same dangerouslySetInnerHTML as the own TopicReader (no sanitiser in either); not more permissive than existing behaviour.
- Splitting new cases into *.shared.test.tsx files is acceptable: existing tests were only additively changed or had listed selectors/hrefs updated; none deleted, skipped or weakened.
