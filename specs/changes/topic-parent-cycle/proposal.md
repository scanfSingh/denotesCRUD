# Proposal: topic-parent-cycle

## Problem Statement
A topic can be given itself or one of its own subtopics as its parent. Either makes a loop in the topic tree: `buildTree` (`lib/topics/tree.ts`) attaches every member of the loop under another member, so none is reachable from a root and the whole loop, with everything below it, drops out of the tree.

- **Self-parent**: `updateTopic` (`app/actions.ts`) and `TopicService.update` (Java) silently ignore a parent that is exactly equal to the topic id. The same id in another letter case, or padded with spaces, is stored.
- **Descendant parent**: neither side checks it. `updateTopic(A, parent=B)`, where B is below A, is stored as is.
- **Letter case**: `parentTopicId` is stored as a string as received. An uppercase parent id does not match the lowercase `_id` strings used by the tree and by the subtree walk, so it would also hide a loop from any check.

## Goals
- Reject a move that makes a topic its own parent or puts it under its own descendant, on the Next/Mongo path and in the Java topics API, with identical messages.
- Keep title and content edits working on topics already stored in a loop: the checks run only when the parent actually changes.
- Store parent ids in one canonical form (lowercase) from now on.
- Give the owner a read-only list of loops already stored.

## Non-Goals
- Cleaning up existing data (no write script, no migration).
- Requiring the parent to exist or to belong to the caller. A missing or foreign parent id is still accepted, as today.
- Preventing loops from two concurrent updates (no transactions or locks). The report finds them.
- New env vars or feature flags.
- Changes to the parent picker, delete cascade, export or CV topic code.
- The other follow-ups listed in `specs/changes/linktopics-self-link-case/proposal.md`.

## Acceptance Criteria
- [ ] AC1: With Java off, changing a topic's parent to its own id, in any letter case or with surrounding spaces, returns `{ success: false, error: "A topic cannot be its own parent" }` and writes nothing.
- [ ] AC2: With `JAVA_API_TOPICS` on, Next sends the submitted parent (normalised) to Java, including the topic's own id, and Java decides. The same inputs give the same result as AC1.
- [ ] AC3: With Java off, changing a topic's parent to a child or deeper descendant (any letter case) returns `{ success: false, error: "A topic cannot be moved under one of its subtopics" }` and writes nothing. All lookups are scoped to the caller.
- [ ] AC4: `PUT /api/v1/topics/{id}` returns 400 with `{"error":"A topic cannot be its own parent"}` or `{"error":"A topic cannot be moved under one of its subtopics"}` when a change of parent hits the same cases, and writes nothing. All lookups are scoped by the token's user.
- [ ] AC5: With `JAVA_API_TOPICS` on, those two Java answers reach the caller as the same `error` text, with no Mongo fallback and no re-index.
- [ ] AC6: Moving a topic under an unrelated topic, under its grandparent or a sibling, or to no parent (`""`) still succeeds on both sides. An absent or whitespace-only parent leaves the stored value unchanged.
- [ ] AC7: Create and update store a 24-hex parent id trimmed and lowercased, on both sides. Creating a subtopic with an uppercase parent id succeeds and nests under that parent.
- [ ] AC8: The check terminates when the stored data below the topic already contains a loop. A subtree over 10,000 topics fails a change of parent with the generic error and writes nothing.
- [ ] AC9: A topic already stored in a loop can be repaired by choosing "No Parent" (or a parent outside its subtree) and saving.
- [ ] AC9a: When the submitted parent, normalised, equals the stored parent, normalised, the save succeeds on both sides without running either check, and the stored `parentTopicId` is left untouched. This includes title and content edits on a self-parented topic or a member of a longer loop.
- [ ] AC10: The "Parent topic" picker does not offer the edited topic or any of its descendants (already true; must stay true), and a server rejection is shown in the editor.
- [ ] AC11: `npm run topics:parent-cycles` lists, per user and by id only, every self-parent and every longer loop (each loop once), and prints "No parent cycles found." otherwise. `--user <userId>` limits it to one user. It performs no writes.
- [ ] AC12: No Jest or JUnit test still asserts that a self-parent update succeeds.
- [ ] AC13: No new env var or flag.

## Background
- **Writers of a non-empty `parentTopicId`**: only `createTopic` / `updateTopic` and `TopicService.create` / `update`. `lib/jobReady/cvTopicStore.ts` only unsets it.
- **Editor**: `TopicsEditView` sends the current parent on every save, so an unchanged parent is the normal case and must not be re-checked.
- **Create**: a new topic has a new id and no descendants, so creating it cannot form a self-parent or a loop. Only normalisation applies (AC7).
- **Picker**: `app/topics/components/ParentTopicSelector.tsx` already removes `excludeId` and `getDescendantIds(excludeId)`, and `EditorPane.tsx` passes the edited topic's id. Tests exist in `app/topics/components/__tests__/EditorPane.test.tsx` and `app/topics/__tests__/TopicsEditView.test.tsx`. No UI change. A stale list (another tab) is what the server check covers.
- **Walk**: `collectSubtree` / `idForms` (`lib/topics/cascade.ts`) and the private `TopicService.subtree` already do a user-scoped, loop-safe, capped walk for delete.
