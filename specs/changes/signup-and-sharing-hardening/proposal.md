# Proposal: signup-and-sharing-hardening

## Problem Statement
Signup and mail sending share one definition of a valid email address and one set of request limits. A shared report card has a link, preview image and share dialog that always follow the name format and settings its owner has chosen now.

## Goals
- One address parser for signup, resend, password reset, invites and the mail sender.
- Signup and password reset use the same kind of limits as resending a verification email.
- The report card image always shows the current card and is not stored by caches; its URL carries a version so that previews can refresh.
- A report card link shows no more of the name than the chosen format, and the owner confirms before a link changes.
- Details the owner clears are removed from the stored card.

## Non-Goals
- Changes to sign-in, Google sign-in, stored addresses or existing accounts.
- A data migration, a new feature flag, a new environment variable or a new dependency.
- Changes to the Java backend (it has no signup, mail or report card code).
- Forwarding from an earlier report card link to a new one.
- Refreshing copies held by other sites.

## Acceptance Criteria
### Section 1: signup and mail
- [ ] 1.1 `parseSingleEmail` accepts one address (ASCII or Unicode, IDN or punycode domain), trims it, preserves its case, and returns null for anything else.
- [ ] 1.2 Signup looks up, stores and mails the same parsed address. An invalid address gets "Please enter a valid email address"; the required-field text is unchanged.
- [ ] 1.3 Signup allows 10 requests per hour per IP and 3 per hour per address. Past a limit the reply is "Too many requests. Please try again later.", whether or not the account exists, with no user lookup, hashing or mail.
- [ ] 1.4 Password reset validates the address and applies the same two limits before the user lookup. Its existing replies and lookup are unchanged.
- [ ] 1.5 Resend and invites use the shared parser and otherwise behave as before.
- [ ] 1.6 `sendEmail` sends to one valid address; otherwise it returns false and logs a warning without the address.
- [ ] 1.7 Sign-in accepts the same input as before.

### Section 2: report card image
- [ ] 2.1 Image responses with status 200, 404, 429 and 500 send `Cache-Control: private, no-store` and `X-Robots-Tag: noindex`; 429 keeps `Retry-After: 60`.
- [ ] 2.2 Page metadata, the share result and the owner state use an image URL with `?v=<version>`, which changes on every save. The image renders the current card for any `v`.
- [ ] 2.3 The rendered page has one `og:image`, the versioned URL.

### Section 3: report card link and dialog
- [ ] 3.1 A new link is built from the chosen name format, and the format is stored with it.
- [ ] 3.2 Saving keeps the link when it shows no more than the chosen format, including after a profile name change.
- [ ] 3.3 When the chosen format needs a new link, nothing is saved until the owner confirms. Then the card and link change in one write, and the earlier link returns 404 for page and image.
- [ ] 3.4 Simultaneous saves never leave a card whose link shows more than its stored format.
- [ ] 3.5 A card is served only when its link fits its name format; otherwise page and image return 404 and the owner sees that the link is off. No migration is needed.
- [ ] 3.9 A profile name in the form of an email address is shown as the default name, on the card and in the link.
- [ ] 3.6 Clearing the LinkedIn address or the open to work note removes it from the stored card.
- [ ] 3.7 The dialog shows the warning, labels, messages, link-off state, focus and announcements in design.md "UX".
- [ ] 3.8 Neither the public card nor any action result contains the stored link format, the earlier link or the user id.

## Background
- `registerUser`, `resendVerificationEmail` and `requestPasswordReset` are in `app/actions.ts`; hashed counters are in `lib/security/authRateLimit.ts` and refuse when the store fails.
- `reportCards` holds one document per user, with unique indexes on `slug` and `userId`. The slug is a name part of up to 24 characters plus `-` and a 9-character random suffix.
- The page and image render on request and are limited per IP.
