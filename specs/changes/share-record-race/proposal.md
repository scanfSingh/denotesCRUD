# Proposal: share-record-race

## Problem Statement
`shareTopics` (`app/actions.ts`) reads the share for each owner and friend pair (`findOne`), merges the topic ids in memory, then writes (`updateOne` with `$set` of the whole array, or `insertOne`). Two calls for the same pair at the same moment can:

- both find no share and both insert, leaving two `sharedTopics` documents for one pair; or
- both read the same list and both overwrite it, so the topics added by one call are lost although both callers saw success.

This is the concurrency item that `specs/changes/duplicate-topic-share/proposal.md` listed as a Non-Goal and the owner chose to fix separately.

## Goals
- Concurrent shares to the same friend produce one share record holding every shared topic id.
- The database refuses a second record for the same (sharedBy, sharedWith).
- Operators can list pairs that already have more than one record and, if they choose, merge them.

## Non-Goals
- Sending one email for two concurrent calls. Each successful call still emails, as today.
- Races between sharing and `removeFriend` or topic delete (a share landing just after a friend is removed or a topic is deleted). These exist today and are not changed.
- Read-side merging of duplicate records. Readers already tolerate them.
- Automatic repair of stored data. Nothing modifies existing duplicates unless the owner runs the merge script with `--apply`.
- Any Java change. Sharing is not in Java yet (roadmap slice S2).
- New env vars or feature flags.

## Acceptance Criteria
- [ ] Two simultaneous first shares to the same friend with different topics both succeed and leave one share record containing both topics.
- [ ] Two simultaneous shares to a friend who already has a share record leave the previous topics and both calls' topics in it; neither call removes the other's.
- [ ] A share is still a merge: earlier shared topics are kept, each id is stored once (including when the stored list already holds a duplicate), and `createdAt` and `sharedByName` of an existing record do not change while `updatedAt` does.
- [ ] A first share still stores `sharedBy`, `sharedWith`, `sharedByName` (stored literally, even if it begins with `$`), `topicIds` as ObjectIds, `createdAt` and `updatedAt`.
- [ ] Id normalisation, self-share, friendship, ownership and user-existence checks, their error messages, and the notification email (recipients and topic titles) are unchanged, and a rejected request writes nothing.
- [ ] A unique index on `sharedTopics` (sharedBy, sharedWith) is ensured before the first share write of a server process.
- [ ] If that index cannot be built (duplicate records exist), sharing still succeeds, a warning without ids or error detail is logged, the build is retried on a later share, and no other action is affected.
- [ ] `npm run topics:duplicate-shares` (optionally `-- --user <userId>`) also lists every (sharer, recipient) pair with more than one share record, with the record ids, ids only, and writes nothing.
- [ ] `npm run topics:merge-share-records` without `--apply` prints what it would merge and writes nothing.
- [ ] With `-- --apply`, each duplicated pair ends with one record (the oldest) holding the union of all their topic ids; a record that changed while the script ran is not removed; running it again is safe.

## Background
- **Current semantics are merge, not replace.** The new ids are unioned with the stored ids and the result is de-duplicated. `sharedByName` and `createdAt` are set only on first insert.
- **No index exists on `sharedTopics`.** Indexes are created from app code, best-effort and memoised: `lib/db/indexes.ts` (`ensureAppIndexes`, hot paths) and per-store helpers such as `lib/invites/indexes.ts`. There is no index migration script.
- **A unique index build fails while duplicate documents exist**, so existing data must not be able to break the app.
- **Readers tolerate one or many records per pair.** `getSharedTopics` and `getSharedTopicsByMe` return every record; `flattenShared` (`lib/topics/shared.ts`) and `sharedSummary` (`lib/home/summary.ts`) de-duplicate by topic id and count sharers by `sharedBy`; `app/topics/TopicsEditView.tsx` unions recipient names per topic id. None depends on the order of `topicIds`.
- **Other writers** only remove: `removeFriend` (`deleteMany`), topic delete and `lib/jobReady/cvTopicStore.ts` (`updateMany` with `$pull`), Java `MongoTopicRepository.pullSharedTopics`. None inserts, so none can violate the index.
