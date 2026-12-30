# Proposal: sign-in-hardening

Sign-in, sign-up confirmation and password reset.

## Problem Statement
Sign-in, email confirmation and password reset are how people get into their account. All three follow one clear set of rules: who can set a password, how often something can be tried, how long a link works, and what the person is told.

## Scope
**In:** password sign-in; the current-password check in Profile; sign-up, the confirmation page and resend; password reset; how a typed address is matched to an account; analytics and referrer handling for pages with a token in the address; account creation by sign-up and Google; a duplicate-address report; the matching texts on the privacy page.

**Out:**
- The limits for sign-up, resend and reset requests, the address parser and the mail transport. They keep their values.
- The current-password check for account deletion, which has its own limit.
- Merging, renaming or removing accounts, or rewriting stored addresses. The report only reads.
- New sign-in methods, captchas and two-step sign-in.
- Data migrations, unique indexes, environment variables, dependencies, paid services and feature flags.

**Delivery:** five commits, one per part, in the order below.

**Relation to `first-ten-minutes`:** the inbox screen, its honest send result and its resend stay. The password moves from the sign-up form to the confirmation page, so the next step on that screen reads "open the link, then choose your password".

## User Stories and Acceptance Criteria
Every criterion is a Must unless it says otherwise. "Source" means the client IP address, read the same way as for the existing limits.

### Compatibility
**US-0 (Must)** As someone who already uses the app, I keep my access.

- [ ] AC-0.1 A confirmed account signs in with its existing password and the address as stored. Its password, id and data are unchanged by the release.
- [ ] AC-0.2 Existing sessions stay valid. The release signs nobody out.
- [ ] AC-0.3 Google sign-in works for new accounts, existing Google accounts and confirmed password accounts, and each of these existing accounts keeps its id. An account with a Google provider is never replaced: it keeps id, name and data and becomes confirmed; if it was not confirmed before, a password is added through a reset link. "Last login" is still saved.
- [ ] AC-0.4 Invite links work for password and Google sign-up and for sign-in. An invite is redeemed only once the address is confirmed.
- [ ] AC-0.5 Account deletion works. An account being deleted cannot sign in, be confirmed or be reset, and the data-map guard test covers all newly stored data.
- [ ] AC-0.6 The app starts and all flows work on the existing data with no script to run and no new setting.
- [ ] AC-0.7 The privacy page describes the sign-in records this change stores and how long they are kept.
- [ ] AC-0.8 Tests check equal work by counting lookups, password comparisons and sends. No new test asserts elapsed time.

### Part 1: password attempts are limited
**US-1 (Must)** As an account owner, a known source stays usable for me. **US-2 (Must)** As someone who reached the limit, I know what to do next.

**The limits.** In each 15-minute window, one address accepts 10 attempts from one source and 100 from all sources together. The first limit is the one a person mistyping a password meets, and it affects only their own source. The second bounds the total for an address. A source where the account's password was accepted, set at confirmation or reset in the last 30 days is a *known source*: the overall limit does not apply to it, so a known source stays usable. Sources become known from the first sign-in, confirmation or reset after the release.

- [ ] AC-1.1 The 11th attempt from one source for one address within 15 minutes is refused, also when its password is correct. A different source can still sign in to that address.
- [ ] AC-1.2 The 101st attempt for one address across sources that are not known is refused. A known source stays usable, within its own limit of 10.
- [ ] AC-1.3 An attempt is counted before the account lookup and the password comparison. A refused attempt does neither. An attempt refused by the source limit does not count towards the overall limit.
- [ ] AC-1.4 Counters live in the existing rate-limit store, so all server instances share them. Concurrent attempts are all counted. Keys are one-way codes and hold no readable address or IP.
- [ ] AC-1.5 A wrong password, an unknown address and an account without a password get the same reply, and each does the same lookups and one password comparison. The limit reply is also the same for known and unknown addresses.
- [ ] AC-1.6 At the limit, the login page says: "Too many sign-in attempts. Wait 15 minutes, reset your password, or continue with Google." The reset link and the Google button are usable from there, and the typed address is kept.
- [ ] AC-1.7 A successful sign-in, confirmation or reset clears the source counter for that address and makes the source known, for the source where it was done. The new password works there straight away.
- [ ] AC-1.8 Profile's current-password check has the same two limits, counted per account and separately from sign-in, and before the comparison. At the limit it says to wait 15 minutes or reset the password, and nothing is saved. An account without a password gets a clear message, not a server error.
- [ ] AC-1.9 If the limit store cannot be used, sign-in and the Profile check continue with a temporary counter on each server instance, with the same limits, and the problem is logged without personal data. Shared counting resumes by itself. Sign-up, resend and reset requests are refused with "Please try again later", as with the existing limits.

### Part 2: the confirmed address chooses the password
**US-3 (Must)** As a new user, I confirm my address and set my password in one place. **US-4 (Must)** As the owner of an address, I am the one who decides its password.

**Waiting for confirmation** means that the address is not confirmed and the account has no Google provider.

**The flow.** Sign up with name and address, open the emailed link, choose a password and press "Confirm and sign in". The password is entered once, and there is no separate sign-in afterwards.

- [ ] AC-2.1 The sign-up form asks for name and address, not a password. It says that the password is chosen after opening the emailed link. No password is stored at sign-up. A sign-up form opened before the release still works, and its password field is ignored.
- [ ] AC-2.2 The link opens a page that shows the address and no other account details, a password field with the existing sign-up rules (8 characters, one capital, one number) and "Confirm and sign in". Submitting confirms the account, saves that password, redeems invites, signs in and opens home. If only the automatic sign-in fails, any other account on that browser is signed out and the login page says that the account is ready.
- [ ] AC-2.3 The password chosen on that page is the only one on the account. This holds for every account waiting for confirmation.
- [ ] AC-2.4 Opening the link, any number of times and by any program, changes nothing. Only submitting the page confirms.
- [ ] AC-2.5 The link works on another device or browser than the one used to sign up, including the invite given at sign-up.
- [ ] AC-2.6 Signing up again, or using resend, for an address waiting for confirmation sends a new link. Only the newest link works, there is still one account, and its name is unchanged. The newest sign-up decides which invite counts; resend keeps it. A confirmed account is not changed; its owner gets the existing "you already have an account" email.
- [ ] AC-2.7 A confirmation link sent before the release opens the same page and leads to a working account until its original expiry.
- [ ] AC-2.8 Links last 24 hours and confirm once. Two submissions at the same moment confirm once. The page checks the link when it opens. An expired, used or unknown token, or one for an address that already has a confirmed account with exactly that spelling, shows "This link is no longer valid" with a resend form and links to sign in and reset. A password that breaks the rules shows the rule and keeps the link usable. The token leaves the address bar once read; a reload then shows "Open the link from your email again".
- [ ] AC-2.9 Google sign-in to an address waiting for confirmation, also when it is the only account and differs only in letter case, gives a confirmed Google account with Google's name, no password, and no working confirmation or reset link from before.
- [ ] AC-2.10 New confirmation links are stored only as a one-way hash, and the stored value is not accepted as a link.
- [ ] AC-2.11 Signing in with the right password to an account waiting for confirmation shows "confirm your email first" and offers resend.

### Part 3: password reset
**US-5 (Must)** As someone who forgot my password, I get back in and am told honestly what happens. **US-6 (Must)** As someone whose address is stored with capital letters, I can sign in and reset however I type it.

- [ ] AC-3.1 Every valid address gets the same reply: "Request received. If this address has an account, we'll email a reset link. If nothing arrives in a few minutes, check spam or try again later." This covers unknown, password, Google-only, unconfirmed and closing accounts, and a failed send. The reply never says that an email was sent.
- [ ] AC-3.2 The reply is given before the account lookup, saving and sending, so it does not wait for any of them. The limit is counted by typed address, with the same limit reply for every address.
- [ ] AC-3.3 A Google-only account gets a link that adds a password; Google sign-in keeps working. An account being deleted gets no link.
- [ ] AC-3.4 A reset link is stored only as a one-way hash, and the stored value is not accepted as a link. It lasts 1 hour and works once; of two submissions at the same moment, one succeeds.
- [ ] AC-3.5 After a successful reset, the account's other open reset links stop working. A password that breaks the existing reset rule (6 characters) keeps the link usable. The password is saved exactly as typed.
- [ ] AC-3.6 A successful reset on an account waiting for confirmation also confirms it, ends its confirmation link and redeems its invites.
- [ ] AC-3.7 The reset page takes the token from the link, checks it when it opens, shows no token field and removes the token from the address bar. An expired or used link shows "This link is no longer valid" with a link to request a new one. A page without a token, such as after a reload, shows "Open the link from your email again" and the same link. Reset links requested before the release need to be requested again.
- [ ] AC-3.8 Sign-in, sign-up, resend and reset use the account stored with exactly the typed address. If there is none, they use the one account that differs only in the case of A to Z. If several accounts have exactly the typed address, the first confirmed one is used, else the first. Sign-in accepts every stored address, whatever its format, and the form asks only for an address and a password that are not empty. Email goes to the stored address, except in the case in AC-3.9.
- [ ] AC-3.9 Two accounts that differ only in case stay separate: each is reached by its exact spelling, including through Google. Any other spelling reaches the confirmed one if exactly one of them is confirmed. Otherwise sign-in and reset choose neither. Sign-up then creates no account and sends the "you already have an account" email, without a token, to the typed address. The login page and `/forgot-password` carry the hint "Type your address exactly as you signed up", shown to everyone.

### Part 4: tokens stay out of analytics and referrers
**US-7 (Must)** As someone opening a link from an email, I know that the link stays between me and the app.

- [ ] AC-4.1 Analytics events for the reset, confirmation, invite and login-with-invite pages carry the page path without the token. Table test: token in the path, in the query, percent-encoded, repeated, and beside other parameters.
- [ ] AC-4.2 If an address cannot be read, the event is dropped, not sent as it is.
- [ ] AC-4.3 A request or navigation from these pages to another site, or to another page of the app, carries at most the site's origin as referrer. This includes the referrer that analytics reads. One referrer rule, `strict-origin`, applies to the whole site.
- [ ] AC-4.4 The confirmation route used by links sent before the release follows the same rules, including its redirect.
- [ ] AC-4.5 Other pages are still counted, with their addresses unchanged.
- [ ] AC-4.6 Google sign-in, the confirm and reset forms and invite acceptance work from these pages with the referrer rule active. Sign-in from a page with a token goes to a fixed address, never back to the current one.
- [ ] AC-4.7 The tokens do not appear in the app's own logs.

### Part 5: one address, one account
**US-8 (Must)** As a new user, I get one account even if I press the button twice. **US-9 (Must)** As the owner, I can check for duplicates.

- [ ] AC-5.1 Two sign-ups at the same moment for one new address create one account, and both get the normal accepted reply. The newest link works.
- [ ] AC-5.2 The same holds for a sign-up and a first Google sign-in together, and for two first Google sign-ins. Google ends signed in to the one account, which is confirmed.
- [ ] AC-5.3 The same holds for two sign-ups whose addresses differ only in case.
- [ ] AC-5.4 If a sign-up stops part-way, trying again works at once, with no clean-up by hand. Any temporary record holds no readable address and expires within about an hour.
- [ ] AC-5.5 No unique index is created on any existing or new collection. Existing duplicates stop neither the app from starting nor its other indexes from being created.
- [ ] AC-5.6 `npm run users:duplicate-emails` lists groups of accounts with the same address and groups that differ only in case. It prints account ids and counts, never addresses, and says so when there are none.
- [ ] AC-5.7 The report writes nothing (tested), and exits with an error when the database cannot be read.

## Assumptions
1. The values 10, 100, 15 minutes and 30 days are chosen, not measured. They are constants in one place and can be changed after release.
2. People behind one shared connection share a source, but the source limit is per address, so they do not use up each other's attempts.
3. A confirmation or reset done on one device clears the source limit only for that device's connection. Another connection that reached its limit waits up to 15 minutes.
4. Sign-in stays available during a storage problem.
5. Choosing the password after opening the link counts as no extra step: it replaces the password field at sign-up and the separate sign-in.
6. The reset password rule stays at 6 characters and the sign-up rule at 8 with a capital and a number. Aligning them is a separate product decision.
7. Reset links requested before the release need to be requested again. They last one hour.
8. "Confirm and sign in" signs in to the confirmed account even if another account was signed in on that browser. The page shows the address first.
9. When a typed spelling matches two accounts and neither can be chosen, the typed address is the only one the app can write to without guessing. The email contains no token.
10. A Google sign-in with no exact match, and exactly one account waiting for confirmation in another letter case, is treated like an exact match (AC-2.9).
11. No feature flag: these rules must be the same for everyone at all times, and a flag would keep two versions of sign-in to run and test. Rollback is reverting the release. Afterwards, people with an open confirmation or reset link ask for a new one, and someone who confirms without a password sets it through reset.
12. Real mail, Google and the analytics service cannot be reached here. They are checked with mocks and a local browser run. After release the owner checks one sign-up, one reset and one Google sign-in.

## Decisions
The delivery product owner challenged scope and wording in one round. All points were accepted and there is no open disagreement.

1. An account with a Google provider is never replaced (AC-0.3).
2. Confirmation counts like sign-in and reset for the limits (AC-1.7). Known sources start with the release.
3. "Confirm your email first" with resend is a Must (AC-2.11).
4. The rules for several matching accounts are fixed, including one exception to "email goes to the stored address" (AC-3.8, AC-3.9).
5. Google treats a single waiting account in another letter case like an exact match (AC-2.9).
6. A page reloaded after its token was read asks to open the link again (AC-2.8, AC-3.7).
7. Sign-up forms opened before the release still work (AC-2.1).
8. One referrer rule covers the whole site (AC-4.3). Analytics then shows no internal referrer paths, which is accepted.
9. Sign-in from a page with a token has a fixed target (AC-4.6).
10. The confirmation page shows the address only (AC-2.2).
11. An ordinary, non-unique index on the address supports the lookup (AC-5.5).
