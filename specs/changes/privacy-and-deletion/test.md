# Test Plan: privacy-and-deletion

Write the failing test first. No test calls a real service or asserts elapsed time; the clock is passed in.

**Fake database.** Extend `lib/invites/__testutils__/fakeDb.ts` (used with its `mongodbMock.ts`). It must behave like the real operators for what this change uses:
- Queries: equality with an `ObjectId` never matching its string form (today it does: make this an option, `strictIds`, on for the new suites); `null` also matching a missing field; a whole array and one element of an array; dotted paths; `$or`, `$in`, `$nin`, `$ne`, `$gt`, `$lt`, `$lte`, `$exists`; regular expressions as values.
- Updates: `$set`, `$unset`, `$inc` with dotted paths, `$pull`, `$setOnInsert`, `upsert`; `findOneAndUpdate` with `returnDocument`.
- An operator it does not know throws, in queries as well as updates.
- `state.failOn` stays the way to fail one call; new tests of the fake cover each point above.

**Two-user fixture** `lib/account/__testutils__/twoUsers.ts`: A and B with at least one record in every collection of the inventory, in the stored id forms, including the legacy ones. They are friends; both share, invite (accepted, pending, link) and assign tasks in both directions; one old family has both, one has only A. A third user C is linked to B only. Snapshots compare type, key order and value of every field.

Files: `data` = `lib/account/__tests__/dataMap.test.ts`, `guard` = `dataMap.guard.test.ts`, `run` = `deletion.test.ts`, `confirm` = `confirm.test.ts`, `marker` = `marker.test.ts` (same folder), `acts` = `app/__tests__/account-actions.test.ts`, `session` = `lib/__tests__/auth.deleting.test.ts` ("session check"), `signin` = `lib/__tests__/auth.deleting.test.ts`, `entry` = `app/__tests__/actions.deleting.test.ts`, `verify` = the verify-email suite, `others` = `app/__tests__/others-after-deletion.test.ts`, `mail` = `lib/__tests__/email.deleting.test.ts`, `cron` = the practice-reminders route suite, `card` = `app/profile/__tests__/DeleteAccountSection.test.tsx`, `result` = `app/account-deleted/__tests__/page.test.tsx`, `login` = `app/login/__tests__/deleting.test.tsx`, `docs` = `app/__tests__/account-docs.test.ts`, `settings` = `lib/privacy/__tests__/settings.test.ts`, `admin` = `app/__tests__/admin-privacy-actions.test.ts`, `form` = `app/admin/components/__tests__/PrivacyClient.test.tsx`, `page` = `app/privacy/__tests__/page.test.tsx`, `links` = `app/components/__tests__/PrivacyLink.test.tsx` and the suites of each place, `faq` = `landingContent` and `guestFeatures` suites, `route` = `app/api/interview/__tests__/start-limits.test.ts`, `setup` = `app/mock-interview/__tests__/page.limits.test.tsx`.

## Coverage Map
| # | Behaviour to assert | Test file |
|---|---|---|
| 1 | Flag off: no section; all three actions answer "off"; the database is unchanged and nothing is sent | `acts`, `card` |
| 2 | Every listed text, with 0, 1 and many assigned tasks; the count leaves out unassigned tasks, tasks assigned to A and B's tasks. A failed or limited download leaves the form usable. A failed read shows no form | `confirm`, `card` |
| 3 | Missing, lower-case and wrong word: refused with "word", nothing written; spaces around it are accepted | `confirm`, `card` |
| 4 | Password account, also with Google: right password starts; wrong and empty refuse; a code is not accepted instead; the sixth try is refused without comparing; a counter that cannot be read refuses. Inputs that are not text refuse | `confirm`, `card` |
| 5 | The code goes only to the stored address; the record holds no readable code. Right code once; wrong, expired, used, replaced and a sixth try refuse, each with its error. Two checks at once count twice. The fourth send in an hour is refused | `confirm`, `card` |
| 6 | Not configured, and a failed send: not "sent", no code stored, an earlier code still works, the send of an unconfigured mailer is not counted | `confirm`, `card` |
| 7 | Only admin refused, for `isAdmin` and for a verified ADMIN_EMAIL account; an unverified one and a marked one do not count as others; a non-admin is never refused. After the mark: another admin gone removes the mark, nothing else changed. `setUserAdmin` counts the same way | `confirm`, `run`, `actions.admin.test.ts` |
| 8 | Success signs out, then opens the result page; calling again gives the same status and no change; Profile does not redirect meanwhile | `confirm`, `card`, `result` |
| 9 | After a full run no value anywhere equals or contains A's name, address, its masked form or its hash, A's content or id, except the listed `accountDeletions` and `auth_rate_limits`; after the late sweep also not `accountDeletions`. B's own text naming A stays | `data`, `run` |
| 9 | Every collection in the source is in the table; an added unknown name, and a call that cannot be resolved, fail (tested on sample source text) | `guard` |
| 10 | C's records and all records of B not named in the inventory are identical; each changed record of B differs only in the listed fields; the same run for a user with no data changes nothing | `data` |
| 11 | As B afterwards: friends, requests, shares in both directions, tasks, invites and search load and do not show A; a task B assigned to A is unassigned and can be edited and assigned again; "Address removed" shows with "Revoked" or "Accepted" | `others` |
| 12 | With only the mark set (no step run): card, image, invite landing, redeeming, shares, friends and search show nothing; each of the five notification emails is not sent; reminders and announcements claim nothing. The print page answers as signed out | `others`, `mail`, `reportCard/store`, `announcements/store` and `dailyPractice/store` suites |
| 13 | `jwt` returns null for a marked, missing and malformed id, and the token for an active one, with the flag on and off. A rejected read and one that never answers (fake timers) return the token and do not throw. Two calls with one headers object read once; another request reads again. Every `auth()` caller answers signed out for null | `session`, `marker`, existing route suites |
| 14 | Marked account: right password gives `account_deleting`, wrong password gives null; Google returns the address with the error and writes nothing; sign-up gives the usual reply, sends only the notice, stores nothing and is limited; resend and reset send nothing; an old reset link and a verification link change nothing. Another letter case does not create an account; a different active account still signs in | `signin`, `entry`, `verify`, `login` |
| 15 | For every step: fail there, then resume, and end as after an undisturbed run; run twice; two runs at once. Stop after the mark, after the record and after the user record. The job runs with both flags and the reminders off, and its reply does not change. Late sweep: not before 15 minutes, and it removes records and index entries added after the first run. An error in one deletion does not stop the next or the reminders. A sign-in or sign-up resumes | `run`, `cron`, `signin`, `entry` |
| 16 | A failed index: "pending", user record gone, mark kept; retried until it succeeds; the address can sign up meanwhile. Not configured: "done". The page says "automatically" only with CRON_SECRET, and "Contact ..." or "try signing in" without | `run`, `result` |
| 17 | Sign-up by password and Google after completion creates an empty non-admin account; the late sweep for the old id leaves it unchanged, also its invites | `run`, `signin` |
| 18 | The docs name the flag, the steps, the second device and CRON_SECRET. Captured logs of full, failed and refused runs contain no address, name, content or code | `docs`, `run`, `confirm` |
| 19 | Flag off: `notFound`, no link in any place, not in the sitemap, settings not read | `settings`, `page`, `links`, `sitemap.test.ts` |
| 20 | Empty at first; both actions refuse non-admins; whitespace is missing; a bad address, 101 and 201 characters and control characters are refused and nothing is saved; 100 and 200 are accepted; line breaks only in the period | `settings`, `admin`, `form` |
| 21 | Each value missing in turn: null, and the form names it. A failed read: null, not cached; layout, home and sitemap still render | `settings`, `page`, `links`, `form` |
| 22 | All set: exact values as text, with `<b>` and `&` shown literally; the sentence about no automatic deletion; in the sitemap; saving clears the cache | `page`, `settings`, `sitemap.test.ts` |
| 23 | A link in each place of `ux.md` section 5, only when published; form links open a new tab. The page renders without a session | `links`, `page` |
| 24, 25 | Last sign-in date, usage records, the copy with interviews, what admins see; each service, cookie and storage name of the inventory appears. Each statement read against its source | `page`, review |
| 26 | Every combination of CV removal and deletion on and off: only available ways are named, else the contact; the kept records are mentioned with deletion on | `page`, `cvRemoval` suite |
| 27 | None of "compliant", "GDPR", "guarantee", "never shared" | `page`, review |
| 28 | The copy is in the answer and in the structured data, and both are the same text; the four ways, including none | `faq`, layout suite |
| 29 | Guest FAQ in every combination of CV and interview flags; the file name is mentioned; the new sentence in "Your data" | `faq`, `DownloadDataSection.test.tsx`, review |
| 30 | 100 and 600 accepted, 101 and 601 refused, with spaces around not counted | `route`, `setup` |
| 31 | Page: message under the field, all input and the file kept, no request, focus on the first problem. Server: 400 with text and code; CV not read or saved, no limit, no AI, no interview | `route`, `setup` |
| 32 | A stored role of 300 characters opens, continues, finishes and shows; it is not suggested, the next fitting one is | `setup`, existing continue and finish suites |
| 33 | The longest link `buildInterviewHref` can make passes both checks; blank skills with CV topics longer than 600 pass | `route`, `setupPrefill.test.ts` |

**Existing suites to adapt, nothing weakened:** those that mock `lib/auth.ts` or its database need a user without `deletingAt`; mail suites run without a database, so `mayNotify` must answer true there; flag suites get the two new flags.

## Browser check (5.2)
Production build, throwaway database, no real keys or mail. 360 and 1280 px; light, dark and mono; once by keyboard only.
1. The owner's steps from `QUICK_START.md` with two browsers, once with a password and once with a code.
2. Stop the server during a deletion, start it, call the daily job with its secret: finished. Make the search index fail: "Your account is closed".
3. Sign in, sign up and use a reset link while the account is marked.
4. Publish the privacy page, follow every link, clear one value: 404 and no links, at most 30 seconds later.
5. Role and skills one character over the limit, then exactly at it.
