# Tasks: signup-and-sharing-hardening

## Implementation Checklist

### Package A: signup, reset and mail (section 1; owner: backend-engineer)
Depends on nothing in B. Owns the files marked A in design.md.
- [x] A1 Add `lib/security/emailAddress.ts` and its test (1.1)
- [x] A2 Use the parser in `isValidInviteEmail`; extend `token.test.ts` (1.5)
- [x] A3 Parse the recipient in `sendEmail`; add `email.recipient.test.ts` for both providers (1.6)
- [x] A4 Add `withinMailLimits` in `app/actions.ts`; use it and the parser in `resendVerificationEmail` (1.5)
- [x] A5 Update `registerUser` in the order given in design.md; add `actions.signup-limits.test.ts` (1.2, 1.3)
- [x] A6 Update `requestPasswordReset`; add `actions.password-reset.test.ts` (1.4)
- [x] A7 Mock `next/headers` and `@/lib/security/authRateLimit` in the three existing tests that call `registerUser`
- [x] A8 In `EMAIL_SETUP.md`, replace the rate limiting line with: "**Rate limiting**: password reset requests are limited to 10 per hour per IP and 3 per hour per address"

Text for `SECURITY_NOTES.md`, added by B9 after the `resendVerificationEmail` bullet:
> - `registerUser` and `requestPasswordReset` use the same limits, by hashed IP (10/hour) and hashed email (3/hour), with the key prefixes `signup:` and `reset:`. The limits apply before the users collection is read, and the limited reply is the same for every address.
> - `lib/security/emailAddress.ts` (`parseSingleEmail`) is the one definition of a valid address for signup, resend, reset and invites. `sendEmail` applies it to every recipient. Sign-in does not use it.

### Package B: report card image, link and dialog (sections 2 and 3; owner: frontend-engineer)
Depends on nothing in A. Owns the files marked B in design.md.
- [x] B1 Update `types.ts`, `validate.ts` and the fixture; extend `validate.test.ts` (3.3)
- [x] B2 Add `slugNamePart` and `link.ts` with tests for every row of the design table (3.1, 3.2)
- [x] B3 Add the version to `ogImageUrl`; update `urls.test.ts`, where the base is now the third argument (2.2)
- [x] B4 Update the store: upsert loop, public read, owner read (3.1 to 3.6, 3.8)
- [x] B5 Update `app/report-card-actions.ts` (2.2, 3.3, 3.5, 3.8)
- [x] B6 Update the image route (2.1)
- [x] B7 Update the page metadata (2.2, 2.3)
- [x] B8 Update the dialog as in design.md "UX" (3.7)
- [x] B9 Update `SECURITY_NOTES.md`: "Public report cards" (link follows the chosen name format and stays stable otherwise, confirmed link change, `slugNameFormat`, image headers and version), plus the package A text above
- [x] B10 Use the default name when the profile name is in the form of an email address (3.9)

### After both packages
- [ ] C1 Run `npx tsc --noEmit`, the full Jest suite and `npm run build`
- [ ] C2 Run the end-to-end check in test.md on that build

## Notes
- A and B share no files and can run at the same time. `tsc` covers the whole tree, so an error in the other package's files may be work in progress.
- Order inside B: B1 to B3, then B4, B5, then B6 to B8 in any order.
- The fake collection in `store.test.ts` must honour the full filter (including `$exists`), `$unset`, `matchedCount` and the unique slug.
