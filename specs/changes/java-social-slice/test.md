# Test Plan: java-social-slice

Jest with `@/lib/mongodb`, `@/lib/auth`, `fetch`, `@/lib/email` and `next/cache` mocked; JUnit with MockMvc and a mocked Mongo. No real services. Paths: A = `app/__tests__/`, J = `backend/src/test/java/com/denotes/api/`.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Registry | Eight entries; truth table and independence for both new areas | lib/javaApi/__tests__/config.test.ts | env, logger |
| 2 | Off uses Mongo | No `fetch` when off or misconfigured; Mongo result | A profile-actions.java.test.ts, friend-actions.java.test.ts | fetch, mongodb, auth |
| 3 | Shapes and token | Method, path, body, token `sub`; mapped `Date`s; absent optionals | same; lib/javaApi/__tests__/profileClient.test.ts, friendsClient.test.ts | fetch |
| 4 | Signed out | Today's results, zero `fetch`; 401 on every new route | A tests; J security/JwtSecurityTest.java | auth |
| 5 | Profile read | Name falls back to email; provider/image passthrough; only the caller's `_id` queried with a safe projection | J profile/ProfileControllerTest.java, MongoProfileRepositoryTest.java; A profile-actions | Mockito |
| 6 | Name update | `$set` is exactly `name`, `updatedAt`, filter `_id=sub`; clamp; surrogate becomes U+FFFD; empty submission sends nothing | J profile tests; A profile-actions | Mockito, fetch |
| 7 | Password stays in Next | With `newPassword`, no `fetch`, existing messages, one Mongo update | A profile-actions | mongodb, bcryptjs |
| 8 | Search | Under 2 chars sends nothing; exact filter, `$not /@/`, `_id $ne`, limit 10; escaping; POST body; no email in response | J friends/MongoFriendRepositoryTest.java, FriendControllerTest.java; A friend-actions | Mockito, fetch |
| 9 | Lists | Friend mapping and `friendshipId`; picker drops `friendshipId`; pending sorted `createdAt:-1`, names sanitised in Next | J friends tests; A friend-actions | Mockito, fetch |
| 10 | Send | Each code maps to its message; unknown 404 is generic; rejected row does not block; email called with `(to, toName, fromName)` only on success, rejection logged; case-variant self id creates the row (quirk 1) | J friends/FriendControllerTest.java; A friend-actions; lib/friends/__tests__/socialVectors.test.ts | email, fetch, Mockito |
| 11 | Accept/reject | Filter has id, `to=sub`, `pending`; sender and stranger get 404; bad id takes Mongo path | J friends tests; A friend-actions | Mockito |
| 12 | Remove | One row deleted (quirk 3), then shares both directions; non-friend 404 and no share delete | J friends tests (InOrder); A friend-actions | Mockito |
| 13 | Fallback policy | Reads: timeout, 500, 401, 404 `Not found`, bad JSON fall back. Writes: same give the generic message, no Mongo call, one `fetch`; `JavaApiNotSent` falls back | A tests | fetch, mongodb |
| 14 | Revalidation | Right path after success, none on failure | A tests | next/cache |
| 15 | Vectors | Both sides match every case | lib/friends/__tests__/socialVectors.test.ts; J privacy/PublicNamesVectorsTest.java, friends vector test | none |
| 16 | Redaction | Search, send and profile update leave no name, email, query or token in logs | J logging/LogRedactionTest.java | log capture |
| 17 | Docs and roadmap | Env names documented; S2a rows done, S2b rows `S2` | A java-backend-docs.test.ts, java-roadmap.test.ts | fs |
| 18 | Gates | All four commands pass | CI commands | none |

## Notes
- Database-side behaviour (regex case folding, natural order, `createdAt` ties, concurrent writes) cannot be unit-tested without a real MongoDB; tests assert the filters and sort specs passed to the driver.
- The merge-time Vercel step, Java-first deploy and real email delivery are manual checks.
