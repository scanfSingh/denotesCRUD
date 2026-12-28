# Design: friend-admin-id-case

## Approach
Lowercase the ids before comparing or using them, the same way `linkTopics` does. The previous change added no shared helper for this (it inlines `.toLowerCase()`), so none is introduced; only `loadDotEnvLocal` is reused, by the new report. Lowercasing is used rather than `ObjectId.equals` because the guards must not depend on parsing.

- `createPendingFriendRequest`: lowercase `fromId` and `toId` first, then run the existing self check. The rest of the function, including `findRelation`'s direction comparison against `existing.from.toString()`, then receives canonical ids.
- `sendFriendRequest`: after the session check, inside the existing `try`, `toUserId = toUserId.toLowerCase()`, then the existing self check (kept, so a self request still opens no connection). A non-string argument now throws and returns "Failed to send friend request".
- `setUserAdmin`: after the `ObjectId.isValid` check, lowercase `targetUserId` once and use it for `new ObjectId(...)`; compare against `callerId.toLowerCase()`. Order of the env-admin, self and last-admin refusals is unchanged.

The report is a sibling script, so existing report output and tests stay as they are.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/friends/requests.ts` | modify | `createPendingFriendRequest` only |
| `app/actions.ts` | modify | `sendFriendRequest`, `setUserAdmin` only |
| `lib/friends/__tests__/requests.test.ts` | modify | Case-variant cases |
| `app/__tests__/actions.sendFriendRequest.test.ts` | modify | Case-variant and cleanup cases |
| `app/__tests__/actions.admin.test.ts` | modify | Case cases; the `ObjectId.isValid` mock must accept uppercase hex, as the driver does |
| `scripts/report-self-friendships.js` | add | Read-only report |
| `scripts/__tests__/report-self-friendships.test.ts` | add | |
| `package.json` | modify | Script `friends:self` |
| `QUICK_START.md` | modify | How to run the report |
| `.claude/skills/denotes-project/SKILL.md` | modify | List the new command |

## Data Model
No change. `friendRequests` stays `{ from: ObjectId, to: ObjectId, status: "pending" | "accepted" | "rejected", ... }`; a friendship is an `accepted` row.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `sendFriendRequest` | yes (`getCurrentUserId`) | user id, any case | unchanged shape; self message for any case variant |
| `setUserAdmin` | yes (`isCurrentUserAdmin`) | user id any case, boolean | unchanged shape; self-removal message for any case variant |

## Report script
`node scripts/report-self-friendships.js [--user <userId>]`, using `MONGODB_URI`.
- Exports `findSelfRequests(requests)` and `formatReport(report)`; `main` runs only when executed directly. Follows `scripts/report-topic-self-links.js`.
- One `find` on `friendRequests` (filter `{ from: ObjectId(user) }` when `--user` is given), projection `from`, `to`, `status`.
- A row is reported when `String(from).toLowerCase() === String(to).toLowerCase()`; rows missing either field are skipped.
- Output per user id: counts and request document ids under each status. `accepted` rows are self friendships, `pending` are open self requests, `rejected` are inert. No names or emails.
- Same `--user` validation and error exit as the existing report.

## UI
None.

## Feature Flag / Env
None. `MONGODB_URI` already exists. The fix applies regardless of the friends flags.
