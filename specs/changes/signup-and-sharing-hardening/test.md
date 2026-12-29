# Test Plan: signup-and-sharing-hardening

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1.1 | Parser | Accepts plus tags, apostrophe, dots anywhere, Unicode local part, Indic and punycode domains; trims, preserves case. Null for non-strings, lists, separators, brackets, quotes, inner whitespace or controls, one-label domains, edge hyphens, and lengths 65 / 64 / 255 (local / label / total). Values whose NFKC form is not one address give null. A very long string returns null | `lib/security/__tests__/emailAddress.test.ts` | none |
| 1.2 | Signup address | Lookup, insert and mail get the same trimmed, case-preserved address; invalid and missing texts; a non-string password is "required" | `app/__tests__/actions.signup-limits.test.ts` | mongodb, email, headers, authRateLimit, bcryptjs |
| 1.3 | Signup limits | Keys, limits and window; IP refusal skips the address counter; a refusal gives the same reply for existing and new accounts, with no connect, hash or mail | same | same |
| 1.4 | Reset | Same checks with `reset:` keys; lower-cased lookup; existing replies unchanged | `app/__tests__/actions.password-reset.test.ts` | same |
| 1.5 | Resend, invites | Existing cases pass; one shared-parser case each | `app/__tests__/resendVerification.test.ts`, `lib/invites/__tests__/token.test.ts` | existing |
| 1.6 | Mail sender | Resend and SMTP get the parsed address; an invalid one returns false, calls no provider, and the warning lacks the address | `lib/__tests__/email.recipient.test.ts` | fetch, nodemailer, logger |
| 2.1 | Image headers | 200 (options passed to `ImageResponse`), 404 for flag off and for no card, 429 with `Retry-After`, 500 when a dependency throws; the log call has no slug | `app/u/[slug]/__tests__/opengraph-image.test.tsx` | next/og, store, rateLimit, logger |
| 2.2 | Versioned URL | Version, no version, invalid date, custom base; metadata and both actions use `updatedAt` | `lib/reportCard/__tests__/urls.test.ts`, `page.test.tsx`, `app/__tests__/report-card-actions.test.ts` | store |
| 3.1, 3.2 | Link rule | Every row of the design table; malformed slug; name part at the 24-character cap; `linkChangesFor` order and null card | `lib/reportCard/__tests__/link.test.ts`, `slug.test.ts` | none |
| 3.3 | Confirmed change | Without confirmation no write; with it one write changes slug, format and snapshot, and the earlier slug reads null; only boolean `true` confirms | `store.test.ts`, `validate.test.ts`, actions test | mongodb |
| 3.4 | Simultaneous saves | A change between read and write causes a fresh decision; a duplicate slug on insert or change retries with a new one; a simultaneous first save reuses the document; five failures throw | `store.test.ts` | mongodb |
| 3.5 | Link fits format | A fitting link is served, any other reads null; the owner gets `linkOff` with no slug, url or imageUrl; choosing Full name keeps the link and serves it again | `store.test.ts`, actions test | mongodb |
| 3.6 | Cleared details | Both optional fields are removed when absent; no empty `$unset` | `store.test.ts` | mongodb |
| 3.7 | Dialog | Warning and label follow the select; description and status regions; `acceptLinkChange` true only with the warning; `linkChange` reply keeps values, shows "Not saved yet." and the next save confirms; link-off state for both cases; copy label resets; messages; focus; stopping keeps `linkChangesFor` | `ShareReportCardDialog.test.tsx` | actions |
| 3.8 | Private fields | No `slugNameFormat`, `replacedSlug` or user id in the public card or action results | `store.test.ts`, actions test | mongodb |
| 3.9 | Default name | All formats use the default name for a profile name in the form of an address; the card and link follow on the next confirmed save | `lib/reportCard/__tests__/defaultName.test.ts`, `store.test.ts` | mongodb |

## End-to-end check (production build)
Setup, all outside the repo: a throwaway local MongoDB (none is installed; for example `mongodb-memory-server` in a temp directory), dummy secrets, no mail keys, and `npm run build && npm start` on a free port. Seed a verified user "Ada Lovelace" with a password, five completed interviews scoring at least 8, and an active card with link `ada-lovelace-<9 characters>` and format `full`. Stop only the processes started here, by PID.

1. **200:** `curl -sD- -o img.png "$B/u/<slug>/opengraph-image?v=x"` gives a PNG with `cache-control: private, no-store` and `x-robots-tag: noindex`, and no other `cache-control` value.
2. **404:** an unknown slug gives the same two headers.
3. **429:** 121 requests with one `x-forwarded-for` value within a minute; the last has the two headers and `retry-after: 60`.
4. **HTML:** fetch `/u/<slug>` with a normal and a `LinkedInBot` user agent. There is exactly one `og:image`, ending in `/u/<slug>/opengraph-image?v=<base36>`, and `twitter:image` matches. The host is always the public site URL, so request the path from the local server.
5. **Link change:** sign in, open the dialog, choose "First name only", see the warning, save. The new link and image return 200. The earlier page and image return 404, with no redirect and no name in the page.
6. **Link off:** for a card whose link does not fit its name format, page and image return 404 and the dialog shows "Your link is off". Choosing "Full name" and saving serves the same link again.
7. **Signup:** the 4th signup for one address within an hour gets the limit text.

## Notes
- 1.7 is checked by review: `lib/auth.ts` and `app/login/page.tsx` have no diff.
- 2.3 needs Next's rendered output, so only the end-to-end check covers it.
- The 500 image response is unit-tested only; an unavailable database gives 429.
- How other sites refresh previews cannot be tested here.
