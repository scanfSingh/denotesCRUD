# Signoff: friend-admin-id-case

Generated: 2026-12-28T09:32:34Z
Branch: fix/friend-admin-id-case (e25b73b, compared with origin/main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | 12/12 ticked |
| 2 Spec conformance | ✅ | Diff matches the Impacted Files table; no stubs or missing imports |
| 3 Acceptance criteria | ✅ | All 10 covered; no existing test removed or skipped |
| 4 Safety and hygiene | ✅ | Session and admin checks intact; no new env var or secret; report is read-only |
| 5 Jest | ✅ | 322 suites, 3752 tests passed |
| 6 Type-check and build | ✅ | `tsc --noEmit` and `npm run build` exit 0 |

`backend/` and `infra/` have no diff against origin/main.

## Acceptance Criteria
- [x] AC1 self friend request refused in any case — `app/actions.ts:2322`; test `app/__tests__/actions.sendFriendRequest.test.ts:61`
- [x] AC2 helper returns `self` without database access — `lib/friends/requests.ts:45`; test `lib/friends/__tests__/requests.test.ts:23`
- [x] AC3 other users unaffected with uppercase ids — `lib/friends/requests.ts:45`; tests `lib/friends/__tests__/requests.test.ts:32`, `:40`
- [x] AC4 own admin access kept — `app/actions.ts:2919`; test `app/__tests__/actions.admin.test.ts:196`
- [x] AC5 other admin changes unaffected — `app/actions.ts:2903`; tests `app/__tests__/actions.admin.test.ts:208`, `:217`, `:224`
- [x] AC6 stored self rows can be removed or rejected — `app/actions.ts:2412`, `:2456` (unchanged); tests `app/__tests__/actions.sendFriendRequest.test.ts:82`, `:88`
- [x] AC7 read-only report — `scripts/report-self-friendships.js:21`, `:62`; test `scripts/__tests__/report-self-friendships.test.ts:13`
- [x] AC8 no test asserts a case-variant bypass — reviewed the changed tests
- [x] AC9 no new env var or flag — checked in the diff
- [x] AC10 accepting a stored self request refused — `app/actions.ts:2388`; tests `app/__tests__/actions.sendFriendRequest.test.ts:97`, `:109`

## Known issues
- The report's `--user` handling and live query in `main` have no unit test (accepted gap in `test.md`); they were read, not run against a database.
- With `--user`, the query matches `from` only as an `ObjectId` (`scripts/report-self-friendships.js:62`, as `design.md` specifies). A row with a string-stored `from` appears in the full report but not in the per-user one. The app code reviewed here writes `ObjectId`s.
- `feature/java-social-slice` still needs the same fix before implementation (noted in `proposal.md`).
