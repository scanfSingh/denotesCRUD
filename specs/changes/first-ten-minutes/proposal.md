# Proposal: first-ten-minutes

## Problem Statement
A new visitor who chooses "Get started" is asked to sign in to an account they do not have. After sign-up they are told to check their email even when no email could be sent, and after a CV upload the main home card shows loading bars until the page is reloaded. The admin funnel misses some CV uploads and shows a failed read as zero, so the effect of fixing this cannot be measured.

## Scope
**In:** guest sign-up links and the login page; the home readiness card and CV progress; the screen after sign-up and its resend; the admin funnel's CV step and failed state; "Last login".

**Out:**
- The sign-up, resend and reset limits, the address parser and the mail transport from `signup-and-sharing-hardening`. They stay as they are.
- Changes to password rules, password reset, stored addresses, Google account handling or existing email templates.
- Delivery tracking (bounces, opens). The app knows only whether the mail provider accepted a message.
- Return addresses for protected pages that redirect to `/login` today; they keep returning to home.
- Keeping the return address through the confirmation email. After email confirmation, sign-in goes to home.
- Counting past CV uploads, or filling in past logins. Other admin totals and the user list on a failed read.
- New dependencies, paid services, environment variables, feature flags or data migrations.

**Delivery:** each part is a separate commit, in the order below.

## User Stories and Acceptance Criteria

### Part 1: sign-up links open the create-account form
**US-1 (Must)** As a visitor without an account, I land on the form I need. **US-2 (Must)** As someone with an account, I reach sign-in in one step. **US-3 (Must)** As a visitor who came from a page, I return to it.

- [ ] AC-1.1 These open "Create a new account" with no invite. `GuestHome`: "Get started" (header, closing band, footer), "Get started — it's free", "Start with step 1". `MockInterviewLanding`: "Start practising" (header, closing band), "Start a free mock interview".
- [ ] AC-1.2 "Sign in" on both pages, and "Login" in `Navigation` (desktop and mobile), open "Sign in to your account". So does `/login` with no mode or an unknown mode.
- [ ] AC-1.3 The create-account form is the first form shown; the sign-in form does not appear before it. One click switches between the two. Following a `/login` link while the create-account form is open shows the sign-in form. Switching forms updates `mode` in the URL and keeps the invite and return address.
- [ ] AC-1.4 Invite links behave as before: "Create account" and "Sign in" open the matching form with the invite note, and the invite is passed to sign-up, sign-in and Google. A malformed invite is ignored, and the requested form still opens.
- [ ] AC-1.5 The sign-up and sign-in links on `MockInterviewLanding` carry `/mock-interview` as the return address. It is used after password sign-in, after Google, and when a signed-in user opens `/login`. It survives switching forms and the inbox screen while the page stays open.
- [ ] AC-1.6 Only a path inside this app is accepted as a return address. The checks apply to the normalised path. Table test: `/mock-interview` and `/topics?mode=view` are kept. A full URL, `//host`, `/.//host`, `/x/..//host`, `/./login`, a value with a backslash or control character, a path under `/api` or `/login`, an empty value and a value over 512 characters all lead to `/`.
- [ ] AC-1.7 With no return address, password and Google sign-in go to `/`, and the Google call has the same arguments as today.

### Part 2: the readiness card refreshes by itself
**US-4 (Must)** As a new user, I upload a CV on home and see the result without reloading. **US-5 (Must)** If it fails or takes too long, I am told and can try again.

- [ ] AC-2.1 When topic creation reaches "done" on an open home page, readiness is requested once and the card shows it with no reload. The same happens after "Replace CV", and figures from the earlier CV are not shown as current.
- [ ] AC-2.2 If topics were already done when the page loaded, no extra readiness request is made.
- [ ] AC-2.3 While readiness loads, the card shows visible text saying that the summary is being prepared, announced to screen readers. Loading bars alone are not enough.
- [ ] AC-2.4 If the readiness request fails, or has no answer after 15 seconds, the card shows "Couldn't load your readiness summary." and Retry. Retry repeats only that request. A late answer still replaces the message.
- [ ] AC-2.5 If topic creation returns an error part-way (server, connection or daily limit), the progress bar is replaced by the error and "Try again". Topics already created are kept.
- [ ] AC-2.6 If the status, the done count and the failed count all stay unchanged for 3 minutes (fake timers in tests), the page stops asking and shows a message that this is taking longer than expected, with "Try again". This also covers a request that never answers. "Try again" continues the same plan.
- [ ] AC-2.7 With the readiness flag off, or no CV topics to show, "CV topics ready" appears as today. The partial and plan-failed states are unchanged. The Profile CV section, which shares the upload code, still uploads, resumes and shows errors.

### Part 3: "Check your inbox"
**US-6 (Must)** As someone who just signed up, I know whether an email was sent and what to do next. **US-7 (Must)** I can ask for another email.

**What "honest" means here.** Every accepted sign-up sends exactly one email to the address, and the screen reports the real result of that send. Because every address gets an email, the result says something about the mail service and nothing about the account. Resend cannot do this, because it sends only when an account is waiting for confirmation. Its reply therefore says what was requested and does not claim that anything was sent.

- [ ] AC-3.1 After an accepted sign-up, the inbox screen replaces the form, headed "Check your inbox", or "We couldn't send your email" when the send failed (the same for every account). It shows the address, the next step (open the link, then sign in), a hint to check spam, "Resend email", "Use a different email" and "Sign in". Everyone also sees the line "Signed up before? Use your original password or reset it." Focus moves to the heading.
- [ ] AC-3.2 Sent: the screen says that we sent an email to the address. It does not say that it arrived.
- [ ] AC-3.3 Not sent (the mail helper returns false or throws): the screen says that we could not send the email just now, and offers resend. It never says "check your email" as if one had been sent. A new account is kept.
- [ ] AC-3.4 For a new address, an unconfirmed account and a confirmed account (password or Google), `registerUser` returns deeply equal results when the send succeeds, and deeply equal results when it fails. The screen is the same apart from the address typed.
- [ ] AC-3.5 New and unconfirmed accounts get the existing verification email. A confirmed account gets a new short email saying that the address already has an account, with links to sign in and to reset the password, and mentions Google sign-in as an option. It contains no verification link, and the account document is not changed.
- [ ] AC-3.6 Each accepted request does one password hash and one send, whichever case applies.
- [ ] AC-3.7 Validation errors, the sign-up limits and their order are unchanged: a refused request does no lookup, hashing or mail, and the form stays with the message and the typed values. A server error before the account is saved shows an error on the form, not the inbox screen. If the sign-up or resend call itself rejects, the button is re-enabled and an error shows.
- [ ] AC-3.8 "Resend email" uses `resendVerificationEmail` with its existing limits. The button is disabled while a request runs. Past the limit it shows "Too many requests. Please try again later." and the screen stays usable.
- [ ] AC-3.9 The accepted resend reply is the same for unknown, confirmed and unconfirmed addresses, and when the send, or saving the new link, fails. It reads: "Request received. We send a new link only if this address is waiting to be confirmed. If nothing arrives in a few minutes, check spam or try again later." The login page and the verification banner use the same text.
- [ ] AC-3.11 The address is not put in the page URL or in logs. "Use a different email" returns to the create-account form with an empty password. A reload also returns to that form, through `mode` in the URL.
- [ ] AC-3.12 Sign-in with the right password on an unconfirmed account still offers resend, as today.

### Part 4: admin funnel and "Last login"
**US-8 (Must)** As an admin, I can trust the funnel. **US-9 (Must)** As an admin, I can see when someone last signed in.

- [ ] AC-4.1 Starting an interview with a CV file records `cv_uploaded` once the CV is saved, even if creating the interview then fails. Starting with the saved CV, or with a file that is refused or unreadable, records nothing.
- [ ] AC-4.2 A user who uploads both on home and at interview start counts once. If recording fails, the interview starts normally.
- [ ] AC-4.3 If any funnel read fails, the section says that the funnel could not be loaded and to reload the page. It shows no counts or percentages, the rest of the overview still renders, and the error is logged without personal data.
- [ ] AC-4.4 A successful read with no activity still shows zeros, and analytics off still shows "Analytics is off".
- [ ] AC-4.6 A successful password or Google sign-in, including a first Google sign-in, sets `lastLoginAt` on that user to the current time. A wrong password, an unconfirmed account, a refused Google sign-in, and opening a page with an existing session do not.
- [ ] AC-4.7 The write is scheduled with `after()` from `next/server`, as `lib/rag/ingest.ts` does. If scheduling or saving `lastLoginAt` fails or never answers, sign-in completes with the same result and is not held up. Tested for both methods.
- [ ] AC-4.8 User details show the recorded date, or "Not recorded" when there is none or it is not a valid date. "Never" is no longer shown.

## Assumptions
1. "Start with step 1" and "Start a free mock interview" count as sign-up buttons: the first step is creating an account, and guests cannot start an interview.
2. `Navigation` has only a "Login" link, so it keeps opening sign-in. No second button is added.
3. "Sent" means that the mail provider accepted the message. That is the most the app can know.
4. An email to people who already have an account is acceptable. It is what lets the screen be truthful, and it uses the existing sender and limits.
5. The limits of 15 seconds and 3 minutes are chosen, not measured. The second is longer than the 2-minute generation lock, so an abandoned run can recover first.
6. A CV upload counts when the text has been read and saved, as on home. Someone whose earlier upload was not counted is counted at their next upload.
7. "Last login" means the last sign-in, not the last visit. People who stay signed in show "Not recorded" until they next sign in.
8. No feature flag: a flag would keep two versions of sign-up alive. Reverting the change is a safe rollback, because the only new stored data is one optional date and existing event names.
9. Real mail and Google cannot be tested here. Their behaviour is checked with mocks, and the owner checks one real sign-up and one Google sign-in after release.

## Decisions
The delivery product owner challenged scope and wording in one round. All points were accepted and there is no open disagreement. Three "Should" items were left out to keep the change small: keeping the return address through the confirmation email, a separate resend message when mail is not set up, and a note in the funnel about when interview uploads started to count.
