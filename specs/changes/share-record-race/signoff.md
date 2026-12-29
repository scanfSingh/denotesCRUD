# Signoff: share-record-race

Generated: 2026-12-29T02:41:53Z
Branch: fix/share-record-race (reviewed at 8404edd, against origin/main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All items ticked |
| 2 Spec conformance | pass | Matches design; no stubs or unlisted production files |
| 3 Acceptance criteria | pass | See below |
| 4 Safety and hygiene | pass | Session, friendship and ownership checks and email code unchanged; report has no writes; no new env vars |
| 5 Jest | pass | 344 suites, 4023 tests |
| 6 tsc and build | pass | Both exit 0 |

## Acceptance Criteria
- [x] Concurrent first shares give one record with both topics — `app/actions.ts:1821-1835`; test `app/__tests__/actions.shareTopics.test.ts:240`
- [x] Concurrent repeat shares lose nothing — `app/actions.ts:1827`; test `:252`
- [x] Merge semantics, de-duplication, createdAt and sharedByName kept — `app/actions.ts:1827-1830`; tests `:165`, `:178`, `:272`
- [x] First-share document, name stored literally — `app/actions.ts:1823-1834`; test `:261`
- [x] Normalisation, checks, messages and email unchanged; rejection writes nothing — `app/actions.ts:1741-1814`; tests `:192`, `:199-237`
- [x] Unique index ensured before first write — `app/actions.ts:1816`, `lib/topics/shareIndexes.ts:12`; tests `:283`, `lib/topics/__tests__/shareIndexes.test.ts`
- [x] Index failure is harmless and retried — `lib/topics/shareIndexes.ts:13-16`; test `:289` and helper tests
- [x] Report lists repeated pairs, ids only, read-only — `scripts/report-duplicate-shares.js:55`; test `scripts/__tests__/report-duplicate-shares.test.ts`
- [x] Merge dry run writes nothing — `scripts/merge-duplicate-share-records.js:101`; test `scripts/__tests__/merge-duplicate-share-records.test.ts`
- [x] Apply keeps oldest with union, changed records survive, rerun safe — `scripts/merge-duplicate-share-records.js:52-70`; same test file

## Known issues
- Not verified against a real MongoDB server: unique index enforcement, the upsert's duplicate-key retry and pipeline evaluation are covered only by fakes.
- Merge script: if a topic is deleted between the script's read and its `$addToSet`, the deleted id is written back into the kept record. The extra record is then skipped as changed, and a rerun does not remove the id. Accepted: it needs a delete during an owner-run script, readers resolve topics from the `topics` collection so nothing is shown, and `topics:orphans` lists it.
- While duplicate pairs exist the index is missing, so two simultaneous first shares to a new friend can still create two records (documented in the design rollout).
