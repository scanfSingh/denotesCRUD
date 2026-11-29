# Design: friends-email-masking

## Approach
Add a pure, dependency-free privacy module (`lib/privacy/maskEmail.ts`, `lib/privacy/publicUser.ts`) and route every other-user payload through it in `app/actions.ts`. The `User`, `Friend` and `Family.members[]` types replace `email` with `maskedEmail`, so any leftover raw-email use fails type-checking. Display names go through `publicDisplayName(user)` on write and `sanitizeStoredName(name)` on read. The read-side pass covers legacy documents whose `name`, `fromName`, `toName`, `assignedToName`, `createdByName`, `sharedByName` or `sharedWithNames` already hold a raw email.

`searchUsers` is rewritten. It escapes the query, matches on `name` (excluding any stored name that contains `@`) or on an exact lowercase full-email equality, and maps through `toPublicUser`. `getAllUsers` (no consumers) is deleted. The UI swaps `email` for `maskedEmail` via a small `MaskedEmail` component (visible masked text plus an sr-only note). Keys and values are already user ids; the audit confirms nothing keys on email.

Admin actions remain unmasked on purpose (already gated by `isCurrentUserAdmin()`). The caller's own email on Profile, Navigation and LogoutButton is untouched. Notification emails still go to the recipient's real address, but every name they embed comes from `publicDisplayName`.

### Masking spec (`maskEmail(email: string | null | undefined): string`)
1. Non-string or blank after `trim()` returns `""`.
2. Lowercase and trim. Split at the LAST `@`. If there is no `@`, or the local part or domain is empty, or the domain has no non-empty label, return `"***"`. The function never throws, never returns the original string, and never returns a substring longer than one visible code point of the local part.
3. Plus-tag: `base` = text before the first `+`. The tag (everything from the first `+`) is never shown.
4. Local mask: use `Array.from` (code points, so surrogate pairs stay intact). Whether to show the first character depends on the length of the FULL local part, tag included. If the full local part has 3 or more code points and `base` is non-empty, return the first code point of `base` + `***`. Otherwise return `***`. So `a@x` and `ab@x` give `***@...`, a bare `+tag@x` gives `***@...` (empty base), and `jo+news@gmail.com` gives `j***@gmail.com` (full local is 7 code points).
5. Domain mask: if the domain is in `PUBLIC_EMAIL_DOMAINS` (gmail.com, googlemail.com, outlook.com, hotmail.com, live.com, msn.com, yahoo.com, ymail.com, icloud.com, me.com, aol.com, proton.me, protonmail.com, gmx.com, zoho.com), keep it in full. Otherwise replace the whole first label with its first code point + `***` (`sentinel.user@secret-corp.com` gives `s***@s***.com`), then the remaining labels unchanged (`acme-corp.co.uk` becomes `a***.co.uk`). A single-label domain becomes `x***`.
6. Result is `${maskedLocal}@${maskedDomain}`.

### Helpers (`lib/privacy/publicUser.ts`)
- `looksLikeEmail(s)`: `/^[^\s@]+@[^\s@]+$/` on the trimmed value.
- `maskEmailsInText(s)`: replaces every email-shaped token inside free text with `maskEmail(token)`. Used for names such as "Bob bob@x.com".
- `sanitizeStoredName(name?: string | null): string`: trims and returns `maskEmailsInText(name)`. Empty returns `""`.
- `publicDisplayName({ name, email })`: `sanitizeStoredName(name)` if non-empty, else `maskEmail(email)` if non-empty, else `"Unnamed user"`.
- `toPublicUser(doc)`: returns `{ _id: string, name: publicDisplayName(doc), maskedEmail: maskEmail(doc.email) }`. It never copies `email` or any other field.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/privacy/maskEmail.ts | add | `maskEmail`, `PUBLIC_EMAIL_DOMAINS` |
| lib/privacy/publicUser.ts | add | `looksLikeEmail`, `maskEmailsInText`, `sanitizeStoredName`, `publicDisplayName`, `toPublicUser`, `PublicUser` type |
| lib/privacy/__tests__/maskEmail.test.ts | add | Unit tests for the mask rules |
| lib/privacy/__tests__/publicUser.test.ts | add | Unit tests for the helpers |
| app/actions.ts | modify | `User`, `Friend` and `Family` types; `getFriends`, `getFriendsForSharing`, `searchUsers`, `getPendingFriendRequests`, `sendFriendRequest`, `getFamilies`, `createTask`, `updateTask`, `getTasks`, `shareTopics`, `getSharedTopics`, `getSharedTopicsByMe`; delete `getAllUsers`; admin and profile actions unchanged |
| app/__tests__/actions.email-privacy.test.ts | add | Sentinel-email JSON tests against mocked Mongo |
| app/components/MaskedEmail.tsx | add | Server-safe presentational component: masked text plus sr-only "(email hidden for privacy)" |
| app/components/__tests__/MaskedEmail.test.tsx | add | RTL test |
| app/friends/page.tsx | modify | Render `maskedEmail` via `MaskedEmail`; placeholder and empty-state copy; request rows use sanitised names |
| app/friends/__tests__/page.test.tsx | add | Page test with mocked actions |
| app/components/ShareTopicsModal.tsx | modify | `user.email` becomes `<MaskedEmail>` |
| app/crud/page.tsx | modify | Option label `{user.name} ({user.maskedEmail})` |
| app/families/page.tsx | modify | Member and search rows use `maskedEmail`; placeholder copy |
| lib/email.ts | none | Already renders names only; no change |
| app/admin/page.tsx, getAllUsersForAdmin, getAdminStats | none | Intentionally unmasked, admin-gated |
| app/profile/page.tsx, Navigation.tsx, LogoutButton.tsx, getUserProfile | none | Caller's own email |
| FEATURE_FLAGS.md | none | No flag |

## Data Model
No schema or collection changes. Existing documents may hold a raw email in `name` (register default) or in denormalised `fromName`/`toName`/`assignedToName`/`createdByName`/`sharedByName`/`sharedWithNames`. New writes store `publicDisplayName(...)`, which is a name or a masked email. Reads pass every `*Name` through `sanitizeStoredName`, so no migration is needed. The raw `email` field on `users` is untouched, and auth and email sending still use it server-side.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| searchUsers(query) | yes (`getCurrentUserId`) | string, min 2 chars after trim | `User[]` = `{ _id, name, maskedEmail }`. Matches name substring (regex-escaped; any stored name containing `@` is excluded from name matching) or exact full email (case-insensitive). Excludes self. Limit 10. |
| getFriends() | yes | none | `Friend[]` = `{ _id, name, maskedEmail, friendshipId }` |
| getFriendsForSharing() | yes | none | `User[]` (masked) |
| getPendingFriendRequests() | yes | none | `{ sent, received }` with `fromName`/`toName` passed through `sanitizeStoredName` |
| sendFriendRequest(toUserId) | yes | user id | `{ success, error? }`. Persists sanitised names. Notification email goes to the target's real address with a sanitised sender name |
| acceptFriendRequest, rejectFriendRequest, removeFriend | yes | ids | unchanged (return no user data) |
| getFamilies() | yes | none | `Family` with `members: { userId, name, maskedEmail }[]` |
| createTask, updateTask, getTasks | yes | unchanged | `assignedToName`/`createdByName` sanitised on write and on read |
| shareTopics, getSharedTopics, getSharedTopicsByMe | yes | unchanged | `sharedByName`/`sharedWithNames` sanitised on write and on read |
| getAllUsers | n/a | n/a | removed (no consumers; returned every user's email) |
| getUserProfile | yes | none | unchanged: own email |
| getAllUsersForAdmin, getAdminStats | yes + `isCurrentUserAdmin()` | none | unchanged: full emails, admin only |

Logging: all touched actions keep `logError(scope, error, { userId })`. No email is passed to logs, and `searchUsers` does not log the query.

## UI
- `MaskedEmail` (`app/components/MaskedEmail.tsx`): no `"use client"`, so it works in both server and client trees. It renders `<span>{masked}<span className="sr-only"> (email hidden for privacy)</span></span>` and takes `className`. Colours use `text-gray-500 dark:text-gray-400`, matching the existing rows.
- Friends page (client component, stays so): friend and search rows show `{name}` then `<MaskedEmail>`. The search placeholder becomes "Search by name or exact email (min 2 characters)...". The empty-search copy is unchanged. Requests tab is unchanged because names are sanitised server-side.
- Share modal, `/crud` Assign To select, and Families page swap in the masked value. Keys and option values are already `_id` or `userId`.
- Initials and avatar colour keep deriving from `*Name`. A masked-email name such as `j***@gmail.com` yields the initial "J", which is acceptable.
- No visual layout change; dark: pairs preserved.

## Feature Flag / Env
None. This is a privacy fix and ships always-on. No new env vars. The existing `ADMIN_EMAIL` is unchanged.

## Robustness note (post-review)
`maskEmailsInText` returns early when the string has no "@" and otherwise masks via a linear whitespace-token scan instead of a backtracking regex (the original `/[^\s@]+@[^\s@]+/g` was quadratic on long input). Display names are capped at 100 characters (`MAX_NAME_LENGTH`, via `clampName`): at write time in `updateUserProfile` and `registerUser`, and defensively on read in `sanitizeStoredName` before any processing.
