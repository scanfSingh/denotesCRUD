# Test Plan: share-record-race

## Coverage Map
The `sharedTopics` fake applies `updateOne` upserts atomically (match or insert in one synchronous step) and evaluates only `$set`, `$ifNull`, `$literal`, `$setUnion` and `$$NOW`; it throws on any other operator. It offers yielding `findOne` so a read-then-write implementation fails the race tests.

| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Concurrent first shares | `Promise.all` of two calls with different topics: both succeed, one record with both ids; each write is one `updateOne` with `upsert: true` on the pair | app/__tests__/actions.shareTopics.test.ts | mongodb, auth, email, next/cache, shareIndexes |
| 2 | Concurrent repeat shares | Existing record with A; concurrent B and C leave A, B, C | app/__tests__/actions.shareTopics.test.ts | same |
| 3 | Merge semantics | Stored [A, A, B] plus C gives each once; `createdAt` and `sharedByName` kept, `updatedAt` changed | app/__tests__/actions.shareTopics.test.ts | same |
| 4 | First-share document | All fields present, ids are ObjectIds; a sharer named `$name` is stored literally | app/__tests__/actions.shareTopics.test.ts, app/__tests__/actions.email-privacy.test.ts | same |
| 5 | Checks and email unchanged | Existing rejection and email cases still pass; no write and no index call on rejection | app/__tests__/actions.shareTopics.test.ts | same |
| 6 | Unique index ensured | Helper calls `createIndex({sharedBy:1,sharedWith:1},{unique:true})` once across calls; the action calls it before the first write | lib/topics/__tests__/shareIndexes.test.ts, app/__tests__/actions.shareTopics.test.ts | fake db, logger |
| 7 | Build failure is harmless | Rejecting `createIndex`: resolves, warns without error text, retries on next call; `APP_INDEXES` has no `sharedTopics` entry; with the real helper and a failing fake, the share succeeds | same two files | fake db, logger |
| 8 | Report lists repeated pairs | Two records for a pair listed with ids only, across string/ObjectId forms; reversed direction and single records not listed; existing no-write source check passes | scripts/__tests__/report-duplicate-shares.test.ts | none (pure functions) |
| 9 | Dry run writes nothing | Export a `run({ collection, apply })` used by `main`; without `apply`, only `find` is called | scripts/__tests__/merge-duplicate-share-records.test.ts | fake collection |
| 10 | Apply merges safely | Oldest kept with the union; extra removed; extra changed between read and delete survives and is reported; missing keeper skips the group; second run is a no-op | scripts/__tests__/merge-duplicate-share-records.test.ts | fake collection |

## Notes
- Real server behaviour (unique index enforcement, automatic duplicate-key retry of the upsert, pipeline evaluation) cannot be verified with mocked Mongo. The reviewer records this as an explicit gap.
- The `npm run` wiring and `main` connection code of the scripts are checked by reading.
