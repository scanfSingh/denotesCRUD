# Test Plan: duplicate-topic-share

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Repeated id in one request | `[id, ID, " id "]` succeeds; insert (new share) and update (existing share) hold it once | app/__tests__/actions.shareTopics.test.ts | `@/lib/mongodb`, `@/lib/auth`, `@/lib/email`, `next/cache`, `@/lib/logger` |
| 2 | Repeat share, different case | Stored `[A]`, share `[A upper]`; written array is `[A]` | same | same |
| 3 | Stored duplicate heals | Stored `[A, A, B]`, share `[C]`; written `[A, B, C]` | same | same |
| 4 | Repeated recipient | `[F, F upper]` gives one insert and one `sendTopicSharedEmail` call | same | same |
| 5 | Ownership | Another user's id, and a missing id, alone and next to `[own, own upper]`: exact message, no writes | same | same |
| 6 | Invalid topic id | `"abc"`, a 12-character string, a number, a non-array: exact message, no database write | same; lib/topics/__tests__/shareIds.test.ts | same |
| 7 | Recipient rejections | Invalid id, own id upper case, non-friend: exact messages, no writes | app/__tests__/actions.shareTopics.test.ts | same |
| 8 | Email lists once | Titles passed to `sendTopicSharedEmail` have one entry per topic | same | same |
| 9 | Report | Finds repeats across case and string/ObjectId forms with counts; ignores the same id in different documents; ids only; empty message; source has no write operations | scripts/__tests__/report-duplicate-shares.test.ts | none (pure functions, source read) |

## Notes
- The report's `main()` (connection, `--user`, `package.json` entry) is checked by reading the code; tests never connect to Mongo.
- The read-side conclusion rests on code already covered by `lib/topics/shared.ts` and `lib/home/summary.ts` behaviour; no new test.
