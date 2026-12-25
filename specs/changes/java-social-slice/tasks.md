# Tasks: java-social-slice

## Implementation Checklist
- [ ] 1. Extract `escapeRegex` into `lib/friends/search.ts` and use it in `searchUsers` (no behaviour change).
- [ ] 2. Generate `backend/src/test/resources/vectors/social.json` from the TypeScript (`escapeRegex`, `toPublicUser`, `createPendingFriendRequest` cases); keep the generator script out of the repo.
- [ ] 3. `lib/friends/__tests__/socialVectors.test.ts`.
- [ ] 4. Java: `PublicNames.toPublicUser` with vector test.
- [ ] 5. Java: profile repository, service, controller (`GET /api/v1/profile`).
- [ ] 6. Java: `PUT /api/v1/profile` (name and `updatedAt` only; surrogate replacement).
- [ ] 7. Java: `FriendRepository` / `MongoFriendRepository`.
- [ ] 8. Java: search route.
- [ ] 9. Java: friends list and pending requests routes.
- [ ] 10. Java: send request route (with vector test of the decision rules).
- [ ] 11. Java: accept and reject routes.
- [ ] 12. Java: remove friend route.
- [ ] 13. Java: add new routes to `JwtSecurityTest`; extend `LogRedactionTest`.
- [ ] 14. `lib/javaApi/config.ts`: two entries and helpers; update the pinned registry in `config.test.ts`.
- [ ] 15. `lib/javaApi/profileClient.ts` and test.
- [ ] 16. `lib/javaApi/friendsClient.ts` and test.
- [ ] 17. Branch `getUserProfile` and `updateUserProfile`; add `profile-actions.java.test.ts`.
- [ ] 18. Branch `searchUsers`, `getFriends`, `getPendingFriendRequests`; add read cases to `friend-actions.java.test.ts`.
- [ ] 19. Branch `sendFriendRequest`, `acceptFriendRequest`, `rejectFriendRequest`, `removeFriend`; add write cases.
- [ ] 20. Extend `java-server-only`, `java-backend-docs` and `java-roadmap` tests.
- [ ] 21. Docs: `FEATURE_FLAGS.md` (both variables, merge-time step), `QUICK_START.md`, `backend/README.md` (routes), denotes-project skill.
- [ ] 22. Roadmap: split S2 into S2a/S2b; mark the ten S2a rows `done (JAVA_API_PROFILE)` or `done (JAVA_API_FRIENDS)`; S2b rows stay `S2`.
- [ ] 23. Run `./gradlew test` in `backend/`, then `npm test`, `npx tsc --noEmit`, `npm run build`.

## Notes
- Order: 1-4 groundwork; 5-13 (Java) and 14-16 (clients) are independent; 17-19 need 14-16.
- Registry entries ship in the same PR as the endpoints (roadmap rule 2).
- Existing tests for these actions must pass unedited.
- Do not add indexes, sorts, transactions or quirk fixes. Never read or print `.env.local`.
