# Design: duplicate-topic-share

## Approach
Add a pure helper, `lib/topics/shareIds.ts`, that turns an untrusted list into unique canonical ids or reports it invalid. `shareTopics` runs both its id lists through it before any database work and uses only the results afterwards, so the friendship, ownership and existence checks compare unique counts. The merge with an existing share also lowercases the stored ids before building the `Set`. The user sees no new message for duplicates: the normal success message.

Add a read-only report in the `scripts/report-*.js` family for duplicates already stored. No data is modified by it, and no read path changes.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/topics/shareIds.ts | add | `normalizeShareIds` |
| lib/topics/__tests__/shareIds.test.ts | add | |
| app/actions.ts | modify | `shareTopics` only |
| app/__tests__/actions.shareTopics.test.ts | add | Mongo mocked |
| app/__tests__/actions.email-privacy.test.ts | modify | Its fixture topic id `"top1"` is not 24-hex and would now be rejected; use a 24-hex id |
| scripts/report-duplicate-shares.js | add | Read-only report |
| scripts/__tests__/report-duplicate-shares.test.ts | add | |
| package.json | modify | Script `topics:duplicate-shares` |
| .claude/skills/denotes-project/SKILL.md | modify | List the script under Commands |

## Helper
```ts
/** Trimmed, lowercased, unique (first-seen order) 24-hex ids; null if the input is not an array or any entry is not a valid id. */
export function normalizeShareIds(raw: unknown): string[] | null
```
Valid means a string that matches `^[0-9a-f]{24}$` after trim and lowercase. An invalid entry rejects the whole list; it is never dropped. This also stops the `ObjectId` constructor accepting any 12-byte string.

## `shareTopics` order
1. Auth (unchanged).
2. Existing empty-list messages (unchanged).
3. Normalise topic ids; `null` returns "Some topics not found or you don't have permission".
4. Normalise recipient ids; `null` returns "Some users not found".
5. Self check: normalised recipients include `userId.toLowerCase()`.
6. Friendship, ownership and user-existence checks as today, using the normalised lists.
7. Per unique recipient: insert, or merge `Array.from(new Set([...stored.map(id => id.toString().toLowerCase()), ...topicIds]))`.

The raw parameters must not be used after step 4.

## Report
`scripts/report-duplicate-shares.js`, modelled on `scripts/report-topic-self-links.js` (reuses `loadDotEnvLocal`, same `--user` validation, filter on `sharedBy`).
- Exports `findDuplicateShares(shares)` and `formatReport(report)`.
- Ids compared as lowercase strings, per share document. The same topic in two different documents is not a duplicate.
- Result: `{ [sharedBy]: [{ shareId, topicId, count }] }`. Empty output: "No duplicate shared topic ids found."
- Projection: `sharedBy`, `topicIds`. Only `find`.
- Header comment says how to clear an entry: share any topic with that friend again from the app (the merge rewrites the list without repeats). This sends the usual email.

## Data Model
None. `sharedTopics.topicIds` stays an array of ObjectIds.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `shareTopics` | yes | `topicIds: string[]`, `sharedWithUserIds: string[]` (signature unchanged) | `{ success: true }` or `{ success: false, error }` |

## UI
None.

## Java
No change. When slice S2 ports sharing, it must apply these rules (trim, lowercase, 24-hex, unique, both lists).

## Feature Flag / Env
None. This is a bug fix in an existing flagged feature; the report uses the existing `MONGODB_URI`.
