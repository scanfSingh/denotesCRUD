# Design: share-record-race

## Approach
Replace the read-modify-write in `shareTopics` with one `updateOne` upsert per recipient, keyed on (sharedBy, sharedWith), using an aggregation-pipeline update so the union happens inside the database. A unique index on the same pair makes concurrent first shares converge: the losing upsert hits a duplicate key and MongoDB (4.2+) retries it as an update because the filter is equality on the unique key.

`$addToSet` alone is not used: it would not remove a duplicate already stored, which the duplicate-topic-share change guarantees a repeat share does. It is also not enough on its own to stop two documents; the unique index is what does that.

The index gets its own helper, not an entry in `APP_INDEXES`. While duplicates exist the build fails, and `ensureAppIndexes` resets its memo on any failure, which would make every hot-path action re-run all indexes and log a warning until the data was cleaned.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/topics/shareIndexes.ts | add | `ensureShareIndexes`, modelled on `lib/invites/indexes.ts` |
| lib/topics/__tests__/shareIndexes.test.ts | add | |
| app/actions.ts | modify | `shareTopics` write step only |
| lib/db/indexes.ts | modify | Comment only: `sharedTopics` creates its own index |
| app/__tests__/actions.shareTopics.test.ts | modify | Fake needs upsert with pipeline; add race cases |
| app/__tests__/actions.email-privacy.test.ts | modify | The `shareTopics` case reads `doc.sharedByName` from the recorded write; read it from the pipeline, and mock the index helper |
| scripts/report-duplicate-shares.js | modify | Also report repeated pairs; header comment |
| scripts/__tests__/report-duplicate-shares.test.ts | modify | |
| scripts/merge-duplicate-share-records.js | add | Owner-run write script, dry run by default |
| scripts/__tests__/merge-duplicate-share-records.test.ts | add | |
| package.json | modify | Script `topics:merge-share-records` |
| .claude/skills/denotes-project/SKILL.md | modify | Commands list |

## Index helper
```ts
/** Best-effort, memoised per process, never rejects; a failure resets the memo so a later call retries. */
export function ensureShareIndexes(db: Db): Promise<void>
export function __resetShareIndexesForTests(): void
```
Creates `sharedTopics` `{ sharedBy: 1, sharedWith: 1 }` with `{ unique: true }`. On failure: `logger.warn("lib/topics/shareIndexes", "Could not ensure share index", { operation: "ensureShareIndexes" })`, with no error object.

## `shareTopics` write step
Everything up to and including the user-existence check and names lookup is unchanged. Then `await ensureShareIndexes(db)` (after all validation), and for each recipient:

```ts
await sharedTopicsCollection.updateOne(
  { sharedBy: new ObjectId(userId), sharedWith: new ObjectId(recipientId) },
  [
    {
      $set: {
        topicIds: { $setUnion: [{ $ifNull: ["$topicIds", []] }, uniqueTopicIds.map((id) => new ObjectId(id))] },
        sharedByName: { $ifNull: ["$sharedByName", { $literal: sharedByName }] },
        createdAt: { $ifNull: ["$createdAt", "$$NOW"] },
        updatedAt: "$$NOW",
      },
    },
  ],
  { upsert: true }
);
```
- `$setOnInsert` is not allowed in a pipeline update, hence `$ifNull`.
- `$literal` is required: a display name beginning with `$` would otherwise be read as a field path.
- On upsert, `sharedBy` and `sharedWith` come from the filter.
- `$setUnion` does not keep array order. No reader depends on it.
- No `findOne` or `insertOne` remains. Email and `revalidatePath` are unchanged.

## Report
Add `findDuplicateShareRecords(shares)` returning `{ [sharedBy]: [{ sharedWith, shareIds }] }` (ids lowercased, shareIds sorted) and `formatRecordReport(report)` ("No duplicate share records found." when empty). `main` adds `sharedWith` to the projection and prints both sections. `findDuplicateShares` and `formatReport` keep their behaviour. The source must still contain no write calls. The header comment says to use the merge script for repeated pairs.

## Merge script
`scripts/merge-duplicate-share-records.js`. This is the only write script; it is run by the owner, never by the app, CI or deploy, and does nothing without `--apply`.

- Args: `--apply`, `--user <userId>` (filters `sharedBy`, validated as in the report). Reuses `loadDotEnvLocal`. Ids only in output.
- Exports `planMerges(shares)` (groups of more than one record per pair; keeper = earliest `createdAt`, ties by `_id`) and `applyMerges(collection, plans)`.
- For each extra record, in this order so a crash loses nothing:
  1. `updateOne({ _id: keeper._id }, { $addToSet: { topicIds: { $each: extra.topicIds ?? [] } } })`. If nothing matched (the friend was removed meanwhile), skip the group.
  2. `deleteOne({ _id: extra._id, topicIds: extra.topicIds ?? null })`. If nothing was deleted (the record changed or is gone), report it as skipped and tell the owner to run again.
- It does not create the index. The app builds it on the next share; the owner can confirm with `db.sharedTopics.getIndexes()`.

## Rollout
1. Merge and deploy. With no duplicate records the index is built on the first share and nothing else is needed.
2. Run `npm run topics:duplicate-shares` against production.
3. If pairs are listed, run `npm run topics:merge-share-records`, review, then again with `-- --apply`. Until then the index is missing: existing records are updated atomically, but two simultaneous first shares to a new friend can still create two records.

## Data Model
`sharedTopics` document shape unchanged. New unique index `{ sharedBy: 1, sharedWith: 1 }`.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `shareTopics` | yes | unchanged | unchanged |

## UI
None.

## Java
No change. When slice S2 ports sharing it must use the same single upsert and rely on the same unique index.

## Feature Flag / Env
None (bug fix in an existing flagged feature; scripts use the existing `MONGODB_URI`).
