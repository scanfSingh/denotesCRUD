# Tasks: friends-email-masking

## Implementation Checklist
- [x] 1. Create `lib/privacy/maskEmail.ts` with `PUBLIC_EMAIL_DOMAINS` and `maskEmail()` per the design spec.
- [x] 2. Create `lib/privacy/publicUser.ts` with `looksLikeEmail`, `maskEmailsInText`, `sanitizeStoredName`, `publicDisplayName`, `toPublicUser` and the `PublicUser` type.
- [x] 3. In `app/actions.ts`, change the `User`, `Friend` and `Family.members[]` types: replace `email` with `maskedEmail`.
- [x] 4. In `app/actions.ts`, update `getFriends` to map through `toPublicUser` and keep `friendshipId`.
- [x] 5. In `app/actions.ts`, update `getFriendsForSharing` to return the masked `User` shape.
- [x] 6. In `app/actions.ts`, rewrite `searchUsers`: escape the query, match on name (excluding any stored name containing `@`) or an exact lowercase email, exclude self, map through `toPublicUser`, and remove the unused `friendIds`/`pendingIds` computation.
- [x] 7. In `app/actions.ts`, update `sendFriendRequest` to persist `publicDisplayName` for `fromName`/`toName` and pass sanitised names to `sendFriendRequestEmail`.
- [x] 8. In `app/actions.ts`, update `getPendingFriendRequests` to pass `fromName`/`toName` through `sanitizeStoredName`.
- [x] 9. In `app/actions.ts`, update `getFamilies` to return `maskedEmail` and sanitised names.
- [x] 10. In `app/actions.ts`, update `createTask` and `updateTask` to use `publicDisplayName` for `createdByName`/`assignedToName` and for the names passed to `sendTaskAssignedEmail`.
- [x] 11. In `app/actions.ts`, update `getTasks` to sanitise stored and back-filled `createdByName`/`assignedToName`.
- [x] 12. In `app/actions.ts`, update `shareTopics` to use `publicDisplayName` for `sharedByName`/`sharedWithNames` and for the names passed to `sendTopicSharedEmail`.
- [x] 13. In `app/actions.ts`, update `getSharedTopics` and `getSharedTopicsByMe` to sanitise `sharedByName`, `sharedWithNames` and `recipientName`.
- [x] 14. In `app/actions.ts`, delete `getAllUsers`. Leave `getUserProfile`, `getAllUsersForAdmin` and `getAdminStats` unchanged.
- [x] 15. Create `app/components/MaskedEmail.tsx`.
- [x] 16. Update `app/friends/page.tsx` to use `maskedEmail` via `MaskedEmail` in the friend and search rows, plus the new placeholder.
- [x] 17. Update `app/components/ShareTopicsModal.tsx` to render `MaskedEmail`.
- [x] 18. Update `app/crud/page.tsx` so the Assign To option label is `{user.name} ({user.maskedEmail})`.
- [x] 19. Update `app/families/page.tsx` member and search rows and the placeholder.
- [x] 20. Write `lib/privacy/__tests__/maskEmail.test.ts` and `lib/privacy/__tests__/publicUser.test.ts`.
- [x] 21. Write `app/__tests__/actions.email-privacy.test.ts` (sentinel JSON tests for the actions and the searchUsers matching rules).
- [x] 22. Write `app/components/__tests__/MaskedEmail.test.tsx` and `app/friends/__tests__/page.test.tsx`.
- [x] 23. Update existing tests and mocks that use the old `User`/`Friend` shape (see test.md). Run `npx tsc --noEmit`, `npm test` and `npm run build`.
- [x] 24. Grep `app/` and `lib/` for `\.email` and `|| .*\.email` to confirm the only remaining raw uses are auth, admin, profile, session and email-sending code.

## Notes
- Order: helpers (1-2) before types (3), then actions (4-14), then components (15-19), then tests (20-23).
- Changing the types in task 3 will make `tsc` fail in the consumers until tasks 16-19 land. That is intended, because it is how leftover raw-email use is caught.
- Mongo `$regex` on `name` must exclude any stored name containing `@`. Register defaults `name` to the email, so a plain name-regex would still allow partial-email enumeration.
- `sharedWithNames` and the other `*Name` fields are denormalised, so sanitise on read as well as on write for legacy documents.
- Do not log the search query or any email.
- Follow-ups, not in scope: rate limiting `searchUsers`, and a one-off migration to rewrite stored email-valued names.
