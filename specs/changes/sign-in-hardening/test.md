# Test Plan: sign-in-hardening

Titles start with the criterion, for example `AC-1.1 refuses the 11th attempt`. No real mail, Google, analytics or database. Time limits use fake timers or an injected date; no test asserts elapsed time. Equal work is shown by counting lookups, comparisons and sends. Same-moment cases use `Promise.all` on the in-memory database. `after` is mocked and keeps its callback.

## Files
New: `attempts` = `lib/security/__tests__/passwordAttempts.test.ts`; `authLimit` = `lib/__tests__/auth.limits.test.ts`; `profile` = `app/__tests__/actions.profile-password.test.ts`; `find`, `create`, `confirm`, `google`, `reset` = `findByAddress`, `createAccount`, `confirmation`, `googleAccount`, `passwordReset` `.test.ts` in `lib/account/__tests__/`; `linkActions` = `app/__tests__/account-link-actions.test.ts`; `verifyPage`, `resetPage`, `forgotPage` = `page.test.tsx` in the `__tests__` of each page; `cleanUrl` = `lib/analytics/__tests__/cleanEventUrl.test.ts`; `siteAnalytics` = `app/components/__tests__/SiteAnalytics.test.tsx`; `script` = `scripts/__tests__/report-duplicate-emails.test.ts`; `limitPage` = `app/login/__tests__/page.limit.test.tsx`; `profilePage` = `app/profile/__tests__/page.password.test.tsx`.

Existing: `store` = `authRateLimit.test.ts`; `signup` = `actions.signup-result.test.ts`; `invite` = `actions.register-invite.test.ts`; `resend` = `resendVerification.test.ts`; `resetAction` = `actions.password-reset.test.ts`; `deleting` = `actions.deleting.test.ts` and `auth.deleting.test.ts`; `verified` = `auth.verified-signin.test.ts`; `lastLogin`, `authInvite` = `auth.lastLogin`, `auth.invite`; `route` = `route.invite.test.ts` of verify-email; `headers` = `nextConfig.headers.test.ts`; `mode`, `inboxPage`, `unverified`, `invitePage`, `inbox` = login tests; `indexes`, `guard`, `privacy`, `mail` = their existing tests.

## Coverage map
| AC | Assertion | File |
|---|---|---|
| 0.1 | Stored hash and exact address sign in; user document deeply equal afterwards | `authLimit`, `verified` |
| 0.2 | Existing `jwt` and `session` tests pass unchanged | `deleting` |
| 0.3 | New, existing Google, confirmed password: right id; provider without confirmation keeps id, name, password; last login saved | `google`, `lastLogin` |
| 0.4 | Invite redeemed after confirm, reset and Google, never at sign-up or on opening the link | `confirm`, `reset`, `authInvite`, `invite` |
| 0.5 | Marked account: sign-in, confirm, reset, resend change nothing; guard passes | `deleting`, `confirm`, `reset`, `guard` |
| 0.6 | Accounts in every older shape work with no new field | `confirm`, `google`, `authLimit` |
| 0.7 | New sentence is shown | `privacy` |
| 0.8 | Review: no elapsed-time assertion | review |
| 1.1 | 10 allowed, 11th refused with the right password; other source allowed; spellings that differ in case share the counter | `attempts`, `authLimit` |
| 1.2 | 100 over 10 sources, 101st refused; known source allowed, then limited at 11; record older than 30 days is not known | `attempts` |
| 1.3 | Refused: no `users` read, no compare; source refusal leaves the total unchanged | `attempts`, `authLimit` |
| 1.4 | 11 at once give 10 allowed; keys match `/^pw:[a-z:]+[0-9a-f:]+$/`; no address or IP in any stored value | `attempts` |
| 1.5 | Wrong, unknown, no password: null, one lookup, one compare; limited reply equal for known and unknown | `authLimit` |
| 1.6 | Text, link, focus, address kept, buttons enabled | `limitPage` |
| 1.7 | After sign-in, confirm and reset: counter gone, record written; no record without an IP | `attempts`, `authLimit`, `confirm`, `reset` |
| 1.8 | Separate keys; nothing saved (also the name) when limited or without password; page texts and links | `profile`, `profilePage` |
| 1.9 | Store writes fail: 10 allowed, 11th refused in process, log without address or IP; reads still find a known source; store back: shared count used; failed index creation does not matter; `consumeAuthLimit` still refuses; map stays within its size | `store`, `attempts` |
| 2.1 | No password field; document has no `password`; form with a password field accepted and ignored | `signup`, `mode` |
| 2.2 | Rules, submit, `signIn` arguments, home; sign-in error, no result and exception each sign out, then `/login?verified=true` | `verifyPage`, `linkActions` |
| 2.3 | Old hash replaced by the new one | `confirm` |
| 2.4 | Check action and route perform no write | `confirm`, `route` |
| 2.5 | Confirm needs no cookie; `pendingInviteHash` redeemed | `confirm` |
| 2.6 | Second sign-up and resend: old link invalid, new valid, one account, same name; confirmed document unchanged; confirmed between lookup and update: account-exists email | `signup`, `resend`, `confirm` |
| 2.7 | Old field works until expiry; route redirects with the token encoded; no token | `confirm`, `route` |
| 2.8 | Two at once: one confirmed; expired, used, unknown, confirmed twin: invalid; rule error keeps the link; address bar clean and screen unchanged; reload text | `confirm`, `verifyPage` |
| 2.9 | Without password: same id, Google's name, no verification fields or resets; with password: new account; both also in another letter case; confirm at the same moment: one confirmed account | `google` |
| 2.10 | Only the hash is stored; the hash as a token is invalid | `confirm`, `signup` |
| 2.11 | Code after the right password only; text, focus, resend | `verified`, `unverified` |
| 3.1 | Same reply for unknown, password, Google-only, unconfirmed, closing, failed send | `resetAction`, `forgotPage` |
| 3.2 | Reply before any `connect`; limits by typed address | `resetAction` |
| 3.3 | Google-only gets a link and keeps its provider after reset; closing gets none | `reset`, `deleting` |
| 3.4 | Only the hash stored and not accepted; expiry; two at once: one succeeds | `reset` |
| 3.5 | Other links used; short password keeps the link; hash called with the password including spaces | `reset`, `resetAction` |
| 3.6 | Confirmed, fields gone, invites redeemed; `emailVerifiedAt` of a confirmed account unchanged | `reset` |
| 3.7 | All states; no token field; address bar | `resetPage` |
| 3.8 | Table: exact first, first confirmed of several, single variant, no match, regex characters, U+212A is not k, final newline; one query each; address the parser refuses signs in; form accepts it | `find`, `authLimit`, `mode` |
| 3.9 | Two spellings, 0, 1 and 2 confirmed, through sign-in, reset, sign-up and Google; sign-up creates nothing and mails the typed address; hints | `find`, `signup`, `google`, `mode`, `forgotPage` |
| 4.1, 4.2 | Table from AC-4.1 plus encoded parameter names, encoded path, trailing slash, hash; bad input gives null; component passes the result on | `cleanUrl`, `siteAnalytics` |
| 4.3, 4.4 | One rule, `strict-origin`, for all paths | `headers` |
| 4.5 | Other addresses returned as the same string, also `/login?mode=signup` | `cleanUrl` |
| 4.6 | Every `signIn` call has a target that is not the current address | `invitePage`, `verifyPage` |
| 4.7 | No token in any logger call, also on failure | `confirm`, `reset`, `linkActions` |
| 5.1, 5.3 | Two sign-ups at once, same and different case: one account, both accepted, last stored link confirms | `create`, `signup` |
| 5.2 | Sign-up with Google, Google with Google: one confirmed account and the same id | `google` |
| 5.4 | Insert fails, then works with the same id; release fails, then sign-up finds the account; reservation holds no address, expires, and is renewed on use | `create` |
| 5.5 | `email` index has no `unique`; one failing index does not stop the others | `indexes` |
| 5.6, 5.7 | Groups, none, ids only; source has no write method; exit code 1 | `script` |

## Existing tests that change
| Part | Files | Why |
|---|---|---|
| 1 | `verified`, `lastLogin`, `auth.deleting` | Compare runs in every case; counters are written, so "no writes" looks at `users` only. Mock `passwordAttempts` where limits are not the subject |
| 2 | `signup`, `actions.signup-limits`, `invite`, `resend`, `actions.deleting`, `analytics-instrumentation` | No hash at sign-up, `find` instead of `findOne`, hashed link, stored address as recipient. Use the in-memory database instead of a mocked `findOne` |
| 2 | `auth.google-squatter` (rename to `auth.google-waiting`), `auth.google-verified`, `route`, `mail`, `indexes`, `robots` | Module moved, redirect only, new texts and entries |
| 2 | `mode`, `inboxPage`, `unverified`, `inbox`, `invitePage`, `public-headings` | Form without password, new texts |
| 3 | `resetAction`, `actions.deleting`, `verified`, `public-headings` | One reply, work in `after`, hashed links, `find` |
| 4 | `headers`, `invitePage`, `privacy` | New value, `callbackUrl` |
| 5 | `signup` | The 11000 case now comes from the reserved id |

Everything else in these files stays as strict as before.

## Browser check (task 5.5)
Production build, real local MongoDB, stand-ins for mail and Google; 390 px and desktop, light and dark, keyboard only. **Ana**, **Ben** and **Cy** use separate browser profiles with different forwarded addresses.

1. Before the new build: with the base build, create Ana (confirmed), Ben (signed up, link unopened) and a reset link. Switch builds on the same data: Ana's session and password work; Ben's old link opens the page and confirms; the old reset link asks for a new one.
2. Cy signs up from an invite and opens the link in another profile: address shown, address bar clean, reload text, password rule, confirm, home, friend request present, link then no longer valid.
3. Cy signs up twice with a new address: the first link is invalid, the second works. Then Google before opening the link: Google's name, link invalid.
4. Ana mistypes 10 times: limit message, address kept, link and Google button reachable. Ben's browser signs in to Ana's address with her password. Ana resets and signs in at once.
5. Ana changes her password in Profile; wrong password 11 times shows the limit; a Google-only user sees the "no password" text and adds one through reset.
6. Reset for an unknown, a Google-only and a waiting address: same screen; the waiting one ends confirmed.
7. Two stored accounts that differ only in case: each exact spelling signs in to its own; a third spelling does not; sign-up with it sends the account-exists email. A single account stored with capitals signs in and resets in lower case.
8. Automatic sign-in blocked (stop the sign-in request) while another user is signed in: ends signed out on `/login` with "Your account is ready".
9. Two sign-up requests, and a sign-up with a first Google sign-in, sent together ten times with new addresses: one account each, no leftover reservation. Then run `npm run users:duplicate-emails`.
10. Make writes to `auth_rate_limits` fail: sign-in still works and is limited; sign-up says to try again later. Restore: works again.
11. Network panel: analytics events and `Referer` headers from the reset, confirmation, invite and login-with-invite pages hold no token; Google sign-in works from the invite login; other pages are counted.
12. Server offline: every form shows the connection text, keeps its fields and works again. Password manager stores Cy's address with the new password.
