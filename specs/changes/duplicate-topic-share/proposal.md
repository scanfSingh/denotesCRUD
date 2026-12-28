# Proposal: duplicate-topic-share

## Problem Statement
`shareTopics` (`app/actions.ts`) merges topic ids with a case-sensitive string `Set`. Ids are stored as ObjectIds, where hex case does not matter. When a topic is already shared with a friend (stored ids stringify to lowercase) and is shared again with the id in upper or mixed case, the `Set` keeps both strings and the same ObjectId is written twice into `sharedTopics.topicIds`.

## Goals
- A topic id appears at most once in a share's `topicIds`, whatever its letter case or surrounding whitespace.
- A duplicate in a share request is silently removed; the share succeeds.
- Operators can list the duplicates already stored.

## Non-Goals
- Repairing stored data with a script (the report is read-only).
- A read-side dedupe (nothing renders a stored duplicate twice; see Background).
- Changing notification emails: sharing an already-shared topic again still emails the recipient.
- Concurrent `shareTopics` calls creating two share documents for one sender and recipient, or one call overwriting the other's ids.
- A unique index on `sharedTopics`.
- Any Java change. Sharing is not in Java yet (roadmap slice S2).
- New env vars or feature flags.

## Acceptance Criteria
- [ ] Sharing one topic with its id given several times, in any mix of letter case and surrounding whitespace, succeeds and stores the id once, both for a first share to a friend and for a repeat share.
- [ ] Sharing an already-shared topic again with an upper or mixed case id leaves the share holding that id once.
- [ ] A repeat share to a friend whose stored `topicIds` already contain a duplicate leaves each id once, keeps every other stored id, and adds the new ones.
- [ ] The same friend id given more than once, or in a different case, results in one share for that friend and one email.
- [ ] Sharing a topic the caller does not own, or one that does not exist, is still rejected with "Some topics not found or you don't have permission" and writes nothing, including when mixed with duplicates of an owned id.
- [ ] A topic id that is not 24-hex (or not a string) is rejected with that same message, and nothing is written.
- [ ] A recipient id that is not 24-hex (or not a string) is rejected with "Some users not found"; the caller's own id in any case is rejected with "You cannot share topics with yourself"; a non-friend is still rejected. Nothing is written.
- [ ] The notification email lists each shared topic once.
- [ ] `npm run topics:duplicate-shares` (optionally `-- --user <userId>`) lists, per sharer, each share with a repeated topic id and how many times it appears, using ids only, and writes nothing.

## Background
- **Where duplicates come from.** Only the merge into an existing share. A request that repeats an id (same or different case) does not store a duplicate today: the ownership check compares the number of topics found (Mongo `$in` returns each document once) with the number of ids sent, so it fails with the misleading "Some topics not found or you don't have permission". On a first share, a single upper-case id is stored correctly.
- **Repeat shares in the same case** do not duplicate. A repeat share also collapses lowercase duplicates already stored, because the `Set` sees equal strings, so affected records heal on the next share to that friend.
- **`$addToSet`** is not used on `sharedTopics`; the merge is a `$set` of the whole array. Every writer stores ObjectIds (`shareTopics`; `$pull` in `deleteTopic`, `lib/jobReady/cvTopicStore.ts` and Java `MongoTopicRepository.pullSharedTopics`, which remove all occurrences), so mixed string/ObjectId forms are not expected. The report compares ids as lowercase strings, so it would catch them.
- **Read side.** No topic is rendered twice. `getSharedTopics` and `getSharedTopicsByMe` load topics with `_id: { $in }`, which returns each once; `flattenShared` (`lib/topics/shared.ts`) and `sharedSummary` (`lib/home/summary.ts`) also dedupe by topic id; `app/topics/TopicsEditView.tsx` is the only UI reader of `topicIds` and dedupes recipient names. The raw `topicIds` returned can contain repeats, with no visible effect. No read-side dedupe is warranted.
- **Recipients.** A repeated recipient is rejected today ("Some users not found"), and a case-variant one as a non-friend. The share modal keeps recipients in a `Set`, so the UI cannot send either.
- **Java.** `shareTopics` is listed under slice S2 in `specs/changes/java-common-flag/roadmap.md` and has no Java implementation.
