# Test Plan: friend-admin-id-case

Use fixed lowercase hex ids that contain letters, so uppercasing changes them. `RT` = `lib/friends/__tests__/requests.test.ts`, `FT` = `app/__tests__/actions.sendFriendRequest.test.ts`, `AT` = `app/__tests__/actions.admin.test.ts`.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | AC1 action refuses | Own id uppercase and mixed case: self message; `friendRequests` empty, no email, no revalidate | FT | mongodb, auth, email, next/cache |
| 2 | AC2 helper refuses | `(A, upper A)` and `(upper A, A)` return `self`; no db operations | RT | mongodb (fake db) |
| 3 | AC3 other users unaffected | Uppercase recipient creates one row from A to B; with an existing A to B pending row, `(upper A, B)` returns `pending_sent` | RT | as above |
| 4 | AC4 own admin kept | `setUserAdmin(ME.toUpperCase(), false)`: self message, no `updateOne`; also when ME is the only admin | AT | mongodb, auth |
| 5 | AC5 others unaffected | Uppercase `OTHER` demotes and uppercase `PLAIN` promotes, with a lowercase `_id` in the write filter; existing env and last-admin tests pass | AT | as above |
| 6 | AC6 cleanup works | Seed a self accepted row: `removeFriend(upper ME)` deletes it. Seed a self pending row: `rejectFriendRequest(rowId)` marks it rejected | FT | mongodb, auth |
| 7 | AC7 report | Finds self rows stored as `ObjectId`, string and uppercase string, grouped by user and status; ignores normal rows and rows missing `from`/`to`; no names in output; empty message; source has no write calls (same regexes as `scripts/__tests__/report-topic-self-links.test.ts`) | `scripts/__tests__/report-self-friendships.test.ts` | none (pure functions) |
| 8 | AC8 no quirk tests | Search of `main` found no test pinning either quirk; rows 1 and 4 assert the fix | n/a | n/a |
| 9 | AC9 no new env var or flag | Reviewer checks the diff | n/a | n/a |
| 10 | AC10 accept refused | Seed a self pending row: `acceptFriendRequest(rowId)` returns the self message, no `updateOne`, row stays `pending`, no revalidate. A pending row from another user is still accepted | FT | mongodb, auth, next/cache |

## Existing tests to keep passing
- All of RT, FT, AT, `lib/invites/__tests__/redeem.test.ts`, `app/__tests__/invite-actions.test.ts`.

## Notes
- The report's `--user` handling and live query in `main` are not unit-tested (as with the existing reports); the reviewer reads the code and records this as a gap.
- The mocks do not prove real `ObjectId` parsing; they assert that ids are lowercased and compared correctly.
