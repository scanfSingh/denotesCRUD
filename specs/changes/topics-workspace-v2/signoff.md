# Signoff: topics-workspace-v2

Generated: 2026-11-28T14:11:56Z
Branch: feature/topics-workspace-v2 (implementation uncommitted)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | OK | Only "run tsc/test/build" (done by reviewer, all pass) and the manual browser check (recorded gap) are unticked. |
| 2 Spec conformance | OK | Attempt-1 focus deviation fixed. No hallucinated imports, TODOs, skips. |
| 3 Acceptance criteria | OK | All criteria have code and genuine tests (verified in attempt 1; re-verified the fix). |
| 4 Safety and hygiene | OK | No server code, env vars or secrets touched. |
| 5 Jest | OK | 71 suites, 576 tests passed. |
| 6 tsc and build | OK | tsc --noEmit exit 0; npm run build exit 0. |

## Acceptance Criteria
- [x] All criteria from proposal.md, verified in attempt 1.
- [x] Focus moves only after a user-initiated Collapse/Expand: pendingFocus ref in app/topics/components/TopicNavigator.tsx (effect ~line 66, set in click handlers). Tests: TopicNavigator.test.tsx:166-190 (restored preference does not steal focus) and :154-157 (counterpart focus after click).

## Fix verification
A temporary page-level test (TopicsEditView with localStorage "denotes.topics.navCollapsed"="1") confirmed: Expand navigator is not focused after load, including with initialAction="new"; clicking Expand focuses Collapse. It was deleted afterward. The developer's navigator-level test covers the same mechanism, so a page-level test is not required.

## Known issues
- No browser check at 320/390/768/1024/1440 px, light and dark. Verified by class review and built CSS only. The user should do this manually.
- Non-blocking: drawer's document-level Escape, and drawer z-order below lg (above the top bar). Left as is.
