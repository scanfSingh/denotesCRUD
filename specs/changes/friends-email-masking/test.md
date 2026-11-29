# Test Plan: friends-email-masking

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Mask format and public-domain allowlist | `john.doe@gmail.com` gives `j***@gmail.com`; `jane@acme-corp.co.uk` gives `j***@a***.co.uk`; `sentinel.user@secret-corp.com` gives `s***@s***.com`; `x@localhost` gives `***@l***` | lib/privacy/__tests__/maskEmail.test.ts | none |
| 2 | Short locals, plus-tags, case, Unicode | `a@gmail.com` and `ab@gmail.com` give `***@gmail.com`; `+tag@gmail.com` gives `***@gmail.com`; `jo+news@gmail.com` gives `j***@gmail.com` (length rule uses the full local part, tag never shown); `John@GMAIL.com` gives `j***@gmail.com`; `😀bc@gmail.com` gives `😀***@gmail.com` (no lone surrogate); `élan@x.com` gives `é***@x***.com` | lib/privacy/__tests__/maskEmail.test.ts | none |
| 3 | Never throws or echoes input | `null`, `undefined`, `""` and `"  "` give `""`; `"nope"`, `"@x.com"`, `"a@"` and `"a@."` give `"***"`; output never equals input | lib/privacy/__tests__/maskEmail.test.ts | none |
| 4 | Friends tab shows masked email only | Row has the name and the masked text; `container.innerHTML` does not contain the sentinel email; sr-only note present | app/friends/__tests__/page.test.tsx | `../actions` (getFriends etc.), ProtectedRoute and Navigation stubs |
| 5 | Search results masked | Typing a query and advancing timers renders name and masked email; the DOM lacks the sentinel; the "Send Request" button calls `sendFriendRequest` with the user `_id` | app/friends/__tests__/page.test.tsx | same, with fake timers |
| 6 | Requests tab never shows a raw email | Request with `fromName`/`toName` equal to the masked value renders it; the page never shows the sentinel | app/friends/__tests__/page.test.tsx | same |
| 7 | No full email in action JSON | For each of `getFriends`, `getFriendsForSharing`, `searchUsers`, `getPendingFriendRequests`, `getFamilies`, `getTasks`, `getSharedTopics`, `getSharedTopicsByMe`: with other users whose `email` is `sentinel.user@secret-corp.com` and whose `name` and `*Name` fields are also that email, `JSON.stringify(result)` does not contain `sentinel.user` or `secret-corp.com`, and it contains the masked form | app/__tests__/actions.email-privacy.test.ts | `@/lib/mongodb` (in-memory collection fakes), `@/lib/auth`, `mongodb` ObjectId, `@/lib/email`, `@/lib/logger`, `next/cache`, `bcryptjs`, `@/lib/rag/ingest` |
| 8 | Types drop `email` | `tsc --noEmit` passes. A `// @ts-expect-error` test line that reads `friend.email` on a `Friend` proves the field is gone | app/__tests__/actions.email-privacy.test.ts (type assertion) and `npx tsc --noEmit` | none |
| 9 | searchUsers matching rules | Name substring matches. An exact email (any case, padded) matches and is returned masked. A partial email (`secret`, `jo@gm`) returns nothing for users whose name is not a match. Metacharacters (`(`, `.*`) do not throw or match all. The built Mongo filter contains no unescaped regex from the input | app/__tests__/actions.email-privacy.test.ts | collection fake that records the `find` filter |
| 10 | Self excluded, email-shaped names not matchable by partial text | A user whose stored `name` contains `@` (equal to the email or merely containing one) does not appear for a partial query. Self never appears | app/__tests__/actions.email-privacy.test.ts | same |
| 11 | getAllUsers removed | `import * as actions` has no `getAllUsers` export | app/__tests__/actions.email-privacy.test.ts | same |
| 12 | Persisted names never raw | After `sendFriendRequest`, `createTask`, `updateTask` and `shareTopics` for users with no name, the `insertOne`/`updateOne` payload `fromName`/`toName`/`assignedToName`/`createdByName`/`sharedByName`/`sharedWithNames` contains no raw email | app/__tests__/actions.email-privacy.test.ts | same, capturing writes |
| 13 | Notification emails go to the real address with safe names | `sendFriendRequestEmail`, `sendTaskAssignedEmail` and `sendTopicSharedEmail` mocks get the recipient's real address as arg 1. The sender and assignee name args contain no raw email | app/__tests__/actions.email-privacy.test.ts | same |
| 14 | Assign To dropdown and Share modal | The option text is `Name (j***@gmail.com)`. The raw email is absent and the option value is the user `_id`. The modal row shows the masked email | app/crud/__tests__/page.text-rendering.test.tsx (extend), app/components/__tests__/ShareTopicsModal.test.tsx (add) | `getFriendsForSharing` mock with masked data |
| 15 | Families page masked | Member and search rows show `maskedEmail` | app/families/__tests__/page.test.tsx (add) | `../actions` mock |
| 16 | Own email still visible | Profile still renders `profile.email`; `getUserProfile` returns the caller's own email | app/__tests__/actions.email-privacy.test.ts; existing Navigation test (no change) | same |
| 17 | Admin actions unchanged | `getAllUsersForAdmin` returns full emails for an admin and `[]` for a non-admin | app/__tests__/actions.email-privacy.test.ts | same, with the admin flag on the user doc |
| 18 | No email in logs | With Mongo throwing, the `logError` args for `searchUsers`, `getFriends` and `sendFriendRequest` do not contain the sentinel email | app/__tests__/actions.email-privacy.test.ts | `@/lib/logger` mock |
| 19 | MaskedEmail component | Renders the masked text and an sr-only note; `getByText` finds the masked value | app/components/__tests__/MaskedEmail.test.tsx | none |
| 20 | publicDisplayName and sanitizeStoredName | A name containing an email is masked inline; the empty name falls back to the masked email, then "Unnamed user"; `toPublicUser` output has exactly the keys `_id`, `name`, `maskedEmail` | lib/privacy/__tests__/publicUser.test.ts | none |

## Selectors and fixtures that change
- Friends page: friend rows and search rows previously matched on `friend.email` / `user.email` text. They now match on the masked text or on `getByText(/\*\*\*@/)`. The search input placeholder changes from "Search by email or name (min 2 characters)..." to "Search by name or exact email (min 2 characters)...". Use `getByPlaceholderText` or `getByRole("textbox")`.
- `/crud` Assign To `<option>` text changes from `Name (email)` to `Name (masked)`. In `app/crud/__tests__/page.text-rendering.test.tsx` the `getFriendsForSharing` mock returns `[]`, so no selector breaks, but fixtures must use `maskedEmail`, not `email`.
- ShareTopicsModal user rows render the masked email through `MaskedEmail`, which adds an sr-only span, so `getByText` on the full row text may need `{ exact: false }`.
- Families page placeholder changes to "Search by name or exact email (min 2 chars)...".
- Any mock typed as `User`, `Friend` or `Family` (home, topics and crud tests) that sets `email` must switch to `maskedEmail`. `tsc` will list them.
- Existing tests with a session email (`app/components/__tests__/Navigation.test.tsx`) are unaffected, because they show the caller's own email.

## Notes
- Pure visual checks (colour, dark-mode contrast of the masked text, avatar colour from a masked name) cannot be unit-tested. The reviewer records them as explicit gaps. The `dark:` pairs are checked by reading the code.
- Rate limiting and abuse protection for `searchUsers` are out of scope, so there is no test for them.
- The exact-email lookup remains an existence oracle for someone who already knows the address. This is accepted and documented in proposal.md.
- Tests never touch real Mongo or SMTP. Use in-memory collection fakes.
