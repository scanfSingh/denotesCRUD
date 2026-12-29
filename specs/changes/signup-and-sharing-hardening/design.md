# Design: signup-and-sharing-hardening

## Approach
**Signup and mail.** One pure parser is used by every action that takes an address and once more in `sendEmail`, the single exit for mail. Signup and reset reuse `consumeAuthLimit`.

**Report card.** The document stores the name format its link was built from (`slugNameFormat`). One pure function decides whether a link shows more than a format; the store, the public read and the owner state all use it. A save is one conditional write that succeeds only if the link has not changed since it was read. A link change needs the owner's confirmation.

**Alternatives not chosen.** Links without a name part would be simpler, but would change every existing link. A Mongo transaction is unnecessary because everything is in one document. A migration is unnecessary because older cards can be evaluated when read.

## Impacted Files
| File | Change | Package |
| ---- | ------ | ------- |
| `lib/security/emailAddress.ts` | add | A |
| `lib/security/__tests__/emailAddress.test.ts` | add | A |
| `app/actions.ts` | modify: `registerUser`, `resendVerificationEmail`, `requestPasswordReset` | A |
| `lib/email.ts` | modify: `sendEmail` | A |
| `lib/invites/token.ts` | modify: `isValidInviteEmail` | A |
| `app/__tests__/actions.signup-limits.test.ts` | add | A |
| `app/__tests__/actions.password-reset.test.ts` | add | A |
| `app/__tests__/resendVerification.test.ts` | modify | A |
| `app/__tests__/actions.name-cap.test.ts`, `actions.register-invite.test.ts`, `analytics-instrumentation.test.ts` | modify: mock `next/headers` and `authRateLimit` | A |
| `lib/__tests__/email.recipient.test.ts` | add | A |
| `lib/invites/__tests__/token.test.ts` | modify | A |
| `EMAIL_SETUP.md` | modify: the rate limiting line | A |
| `lib/reportCard/types.ts`, `snapshot.ts`, `slug.ts`, `store.ts`, `urls.ts`, `validate.ts` | modify | B |
| `lib/reportCard/link.ts` | add | B |
| `app/report-card-actions.ts` | modify | B |
| `app/u/[slug]/page.tsx`, `app/u/[slug]/opengraph-image.tsx` | modify | B |
| `app/components/home/ShareReportCardDialog.tsx` | modify | B |
| `lib/reportCard/__tests__/link.test.ts`, `defaultName.test.ts` | add | B |
| `lib/reportCard/__tests__/store.test.ts`, `slug.test.ts`, `urls.test.ts`, `validate.test.ts` | modify | B |
| `lib/reportCard/__testutils__/fixture.ts` | modify: add `updatedAt` | B |
| `app/__tests__/report-card-actions.test.ts` | modify | B |
| `app/u/[slug]/__tests__/page.test.tsx`, `opengraph-image.test.tsx` | modify | B |
| `app/components/home/__tests__/ShareReportCardDialog.test.tsx` | modify | B |
| `SECURITY_NOTES.md` | modify, including the text from package A | B |

Checked, no change: `app/login/page.tsx` (its check also runs for sign-in, so it stays as is), `app/profile/DownloadDataSection.tsx`, `app/reports/report-card/page.tsx`, `lib/export/*`, `lib/db/indexes.ts`, `next.config.js`, `FEATURE_FLAGS.md`, `backend/`.

## Data Model
`reportCards` gets one optional field; no index change and no migration.

```ts
// lib/reportCard/types.ts
export interface ShareInput { /* existing fields */ acceptLinkChange?: boolean }
export interface ReportCardDoc extends ReportCardSnapshot {
  /* existing fields */
  /** Name format the slug was built from. Missing on older cards, read as "full". */
  slugNameFormat?: NameFormat;
}
export interface PublicReportCard extends ReportCardSnapshot { slug: string; updatedAt: Date }
/** Owner only, server side. */
export interface MyReportCard extends PublicReportCard { active: boolean; slugNameFormat?: NameFormat }
```

## Contracts: signup and mail (package A)
```ts
// lib/security/emailAddress.ts
/** The trimmed address (case preserved), or null unless the value is exactly one address. */
export function parseSingleEmail(value: unknown): string | null;
```
1. Not a string, or raw length over 512: null. Then trim; length must be 1 to 254.
2. The trimmed value and its NFKC form must both pass step 3. Return the trimmed value, not the NFKC form.
3. Exactly one `@`. Local part: 1 to 64 characters, each a letter, mark, decimal digit, `.` or one of ``!#$%&'*+-/=?^_`{|}~``; dots may be anywhere. Domain: split on `.`, at least two labels, each 1 to 63 characters of letters, marks, decimal digits or `-`, not starting or ending with `-`.

Lengths are UTF-16 units. Use single character-class patterns with one bounded quantifier. The TypeScript target is ES5, so a `/.../u` literal does not type-check: build the patterns with `new RegExp("...", "u")` at module level. Domain labels with zero-width joiners are entered in punycode.

### `app/actions.ts`
Non-exported helpers and constants (a "use server" file exports only async functions). `RESEND_EMAIL_RE` is removed; the resend window and limit text are reused.
```ts
const INVALID_EMAIL = "Please enter a valid email address";
/** Consumes the IP counter, then the address counter. True when both allow the request. */
async function withinMailLimits(kind: "signup" | "resend" | "reset", email: string): Promise<boolean>;
```
Keys and limits per hour: `<kind>:ip:<hashKey(ip)>` 10, then `<kind>:email:<hashKey(email)>` 3. If the IP counter refuses, the address counter is not consumed. IP: first entry of `x-forwarded-for`, else `"unknown"`, as in resend.

| Action | Order | Replies |
| ------ | ----- | ------- |
| `registerUser(formData)` | email and password are non-empty strings, parse, limits, connect, invite hash, lookup `{ email: parsed }`, then as today | `{success:false,error:"Email and password are required"}`; `{success:false,error:INVALID_EMAIL}`; `{success:false,error:RESEND_RATE_LIMITED}`; others unchanged |
| `resendVerificationEmail(email)` | parse, limits, then as today | unchanged |
| `requestPasswordReset(email)` | non-empty string, parse, limits, connect, lookup `{ email: parsed.toLowerCase() }`, then as today | `"Email is required"`, `INVALID_EMAIL` and `RESEND_RATE_LIMITED` as `{success:false,error}`; others unchanged |

`registerUser` uses the parsed address for the lookup, the stored `email`, the fallback name and the recipient. A `name` that is not a string counts as empty. Keep the line `void trackEvent(inserted?.insertedId?.toString(), "signup")` unchanged; a test reads it.

### Other callers
- `isValidInviteEmail(input)` returns `parseSingleEmail(input) !== null`. Remove the helpers and constants this leaves unused.
- `sendEmail(options)`: first `const to = parseSingleEmail(options.to)`. If null: `logger.warn("lib/email", "Email not sent: recipient is not a single valid address", { operation: "send" })` and return false. Otherwise pass `{ ...options, to }` to either provider.

## Contracts: report card (package B)
### Pure helpers
```ts
// lib/reportCard/slug.ts
/** The slug without its final "-<9 character suffix>", or null when it has another shape. */
export function slugNamePart(slug: string): string | null; // ^([a-z0-9]+(?:-[a-z0-9]+)*)-[a-z2-7]{9}$ and length <= 80, length checked first

// lib/reportCard/link.ts
export function slugShowsMoreThan(a: {
  slug: string; slugNameFormat?: NameFormat; cardName?: string; displayName: string; nameFormat: NameFormat;
}): boolean;
/** Formats, in the order full, first-last-initial, first, for which saving would change the link. */
export function linkChangesFor(
  card: { slug: string; slugNameFormat?: NameFormat; displayName?: string } | null, userName: string | null | undefined
): NameFormat[]; // null card: []; displayName = formatDisplayName(userName, format)

// lib/reportCard/urls.ts
export const ogImageUrl: (slug: string, version?: Date, base?: string) => string;
// `${base}/u/${slug}/opengraph-image` plus `?v=${ms.toString(36)}` when version is a valid date
```
`slugShowsMoreThan`, with rank `first` 0, `first-last-initial` 1, `full` 2:
0. The stored card's name (`cardName`, else `displayName`) has a word in the form of an email address (`hasAddress`): true. `formatDisplayName` returns the default name in that case, so new cards never have one.
1. `rank(nameFormat) >= rank(slugNameFormat ?? "full")`: false.
2. `part = slugNamePart(slug)`; null: true.
3. `allowed = slugify(displayName) || "candidate"`; return false when `part === "candidate"` or `allowed.startsWith(part)`, else true.

| Slug (stored format) | Profile name | Chosen | Result |
| --- | --- | --- | --- |
| `ada-lovelace-…` (full or missing) | Ada Lovelace | first-last-initial, first | true |
| `ada-l-…` (missing) | Ada Lovelace | first-last-initial | false |
| `ada-l-…` (first-last-initial) | Ada Lovelace | first / full | true / false |
| `ada-…` (full) | Ada | any | false |
| `smith-…` (full) | 李 Smith | first | true |
| `ada-l-…` (first-last-initial) | Grace Hopper | first-last-initial / first | false / true |

### Store
```ts
export type UpsertResult =
  | { ok: true; slug: string; slugNameFormat: NameFormat; updatedAt: Date; replacedSlug?: string }
  | { ok: false; reason: "link-change-required" };
export async function upsertReportCard(
  userId: string, snapshot: ReportCardSnapshot, options?: { acceptLinkChange?: boolean }
): Promise<UpsertResult>;
export async function getActiveReportCardBySlug(slug: string): Promise<PublicReportCard | null>;
export async function getMyReportCard(userId: string): Promise<MyReportCard | null>;
```
`upsertReportCard` loops at most `MAX_SLUG_ATTEMPTS` (5) times, then throws. `now` is taken once.
1. `current = findOne({ userId: uid }, { projection: { slug: 1, slugNameFormat: 1, displayName: 1 } })`.
2. No document: `insertOne({ ...snapshot, userId: uid, slug: generateSlug(snapshot.displayName), slugNameFormat: snapshot.nameFormat, active: true, createdAt: now, updatedAt: now })`. Error 11000: next attempt, which also handles a simultaneous first save by the same user.
3. `change = slugShowsMoreThan({ ...current, displayName, nameFormat })` using the snapshot's name fields. If `change` and `acceptLinkChange !== true`: return `link-change-required` with no write.
4. Next link: when `change`, `generateSlug(snapshot.displayName)` and `snapshot.nameFormat`. Otherwise the current slug and the lower rank of `current.slugNameFormat ?? "full"` and `snapshot.nameFormat`.
5. One write:
```ts
updateOne(
  { userId: uid, slug: current.slug, slugNameFormat: current.slugNameFormat ?? { $exists: false } },
  {
    $set: { ...snapshot, slug, slugNameFormat, active: true, updatedAt: now },
    // only the absent ones; omit $unset when both are present
    $unset: { openToWorkNote: "", linkedinUrl: "" },
  }
)
```
`matchedCount` 0 or error 11000: next attempt, deciding again from a fresh read. Other errors are thrown. `replacedSlug` is `current.slug` only when `change`; it is used for revalidation on the server, and never stored, logged or returned to the client.

`PUBLIC_PROJECTION` gains `updatedAt: 1`. The public read uses filter `{ slug, active: true }` and projection `{ ...PUBLIC_PROJECTION, slugNameFormat: 1 }`, returns null when `slugShowsMoreThan(doc)`, and removes `slugNameFormat` from the result. `getMyReportCard` projects the same fields plus `active: 1`.

### Validation
`validateShareInput` sets `acceptLinkChange: raw.acceptLinkChange === true`.

### Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getMyReportCardState` | session | none | `ReportCardState` |
| `shareReportCard` | session | `ShareInput` | `ShareResult` |
| `stopSharingReportCard` | session | none | unchanged |
| `/u/[slug]` | no | slug | page or 404 |
| `/u/[slug]/opengraph-image` | no | slug; `v` is ignored | PNG, 404, 429 or 500 |

```ts
export interface ReportCardState {
  /* existing fields */
  linkOff?: true;                 // active card whose link is off; slug, url and imageUrl are absent
  linkChangesFor?: NameFormat[];  // present whenever the user has a card, active or stopped
}
export type ShareResult =
  | { success: true; slug: string; url: string; imageUrl: string; role: string; verifiedAt: string;
      linkChanged: boolean; linkChangesFor: NameFormat[] }
  | { success: false; error: string; field?: "nameFormat" | "location" | "linkedinUrl"; linkChange?: true };
```
- State: no card `{ shared: false }`; stopped `{ shared: false, linkChangesFor }`; link off `{ shared: true, linkOff: true, role, verifiedAt, settings, linkChangesFor }`; otherwise the existing fields plus `linkChangesFor`. When a card exists, read the current name with `users.findOne({ _id }, { projection: { name: 1 } })`. `linkOff` is `slugShowsMoreThan(card)` on the stored fields.
- Share: `link-change-required` returns `{ success: false, linkChange: true, error: "Saving will change your link. Please confirm and save again." }`, with no event and no revalidation. On success, `linkChanged` is true when there is a `replacedSlug`; `linkChangesFor` uses the returned slug and format with the name already loaded; revalidate `/u/<slug>` and, if present, `/u/<replacedSlug>`. Keep the line `void trackEvent(userId, "report_card_shared")` unchanged.

### Image route
- `export const dynamic = "force-dynamic"`, so that reading request headers inside `try` never raises Next's static-rendering signal.
- `const HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" }` on every response, passed to `ImageResponse` as `{ ...size, headers: HEADERS }`. Next 15.5.7 applies these over its defaults.
- The whole handler body is in `try`. The catch calls `logError("app/u/opengraph-image", error)` with no slug, IP or name, and returns `new Response("Something went wrong", { status: 500, headers: HEADERS })`.
- `ImageResponse` streams: an error while drawing ends the body early, after the status and headers are sent. The headers still apply.
- `consumeAuthLimit` refuses when its store fails, so a database outage normally gives 429, not 500.

### Page
`generateMetadata` uses `ogImageUrl(slug, card.updatedAt)` for both `openGraph.images` and `twitter.images`. Explicit images take precedence over the image file in the same folder.

## UI
`ShareReportCardDialog` stays a client component. `changes = state.linkChangesFor?.includes(nameFormat) ?? false` drives the warning, the submit label and `acceptLinkChange: changes`, so confirmation is sent only when the warning was rendered. On `linkChange`, add the submitted format to `state.linkChangesFor` and set a "not saved yet" flag. After stopping, keep `linkChangesFor` in the state. Reset `copied` in an effect on `state.url`.

## UX
Existing labels, fields, layout and button classes stay unless listed here.
`changes` = the selected format is in `linkChangesFor`.

### 1. Privacy note (all states, replaces `privacyNote`)
> Anyone with the link can see this card. Your email and interview answers are never shown. You can stop sharing any time.
> Copies already taken by other sites or people, such as previews, screenshots and downloads, cannot be recalled. Previews on other sites may take time to update, or may not update at all.

Two `<p>` elements, same `text-xs text-slate-300`.

### 2. Link warning (directly under the name select, only when `changes`)
**W1, live link** (`shared`, not `linkOff`)
> **Saving will change your link.** Your current link will stop working and will not forward to the new one. You will need to share the new link again. If you added this card to your LinkedIn profile as a certificate, add it again with the new link and remove the old entry.

**W2, stopped card or link off**
> **Saving will create a new link.** Your earlier link will not work again and will not forward to the new one. If you added this card to your LinkedIn profile as a certificate, add it again with the new link and remove the old entry.

Style: `rounded-lg border border-amber-400 bg-slate-950 p-3 text-sm text-amber-200`; bold part `font-semibold`. No icon, no extra checkbox: the warning plus the changed button label is the confirmation.
Choosing a format that keeps the link removes the warning and restores the normal button label.

### 3. States
| State | Intro | Submit label | Other actions |
|---|---|---|---|
| Never shared, or stopped and link kept | Publish a public link to your verified scores. (as today) | Create my report card (as today) | Close |
| Stopped, `changes` | same, plus W2 | Create a new link | Close |
| Live, link kept | as today | Save changes (as today) | as today |
| Live, `changes` | as today, plus W1 | Save and change link | as today; URL shown is still the current one |
| Link off, `changes` | section 4, plus W2 | Create a new link | Stop sharing, Close |
| Link off, link kept (for example "Full name") | section 4 | Turn my link back on | Stop sharing, Close |

Labels do not change while busy; buttons are disabled as today.
Never offer the URL, Copy link, Share on LinkedIn, Download image or Add to LinkedIn profile while the link is off.

### 4. Link off (active card, `linkOff: true`)
Heading (`h3`, `text-sm font-semibold text-slate-50`): **Your link is off**
Body, when `changes`:
> Your report card is not public right now. A link can show only as much of your name as the format you choose. Save to create a new link.

Body, when the link is kept:
> Your report card is not public right now. A link can show only as much of your name as the format you choose. Save to turn your link back on.

Do not promise a new link in the second case: a wider format keeps the same link, so the text must follow the select.

### 5. Server asks for confirmation (`linkChange: true`)
Nothing was saved. Keep every field value. Add the submitted format to the local `linkChangesFor`, so W1 or W2 and the matching button label appear. Put this line first inside the warning:
> **Not saved yet.** Check the note below, then save again.

Remove that line when the format changes or the next save starts. The next save sends `acceptLinkChange: true`. Do not also show the red error.
Server `error` text (fallback for other callers): `Saving will change your link. Please confirm and save again.`

### 6. Messages after an action (status region, visible, `text-sm text-emerald-200`)
- First share, or public again with the same link (`linkChanged` false, was not live): `Your report card is public.`
- Saved while live, same link: `Changes saved.`
- Saved, new link (`linkChanged` true): `Your report card has a new link. Share this one from now on. If you added the certificate to LinkedIn, add it again and remove the old entry.`
- Stopped: `Sharing stopped. Your link no longer works.` (from link off: `Sharing stopped.`)

Clear the message when the next action starts. "Link copied" returns to "Copy link" whenever the URL changes. Other errors keep today's text and `role="alert"`.

### 7. Accessibility
- **Warning region:** a `role="status"` wrapper `id="rc-link-change"` is always mounted under the select; only its content appears and disappears. A region mounted together with its text may not be announced.
- **Select:** `aria-describedby="rc-link-change"` only while the warning shows. When the link is off, put `rc-link-off` (the section 4 body) first in the list, since the select takes initial focus and the text above it would be missed.
- **Changing the select** never moves focus; the warning is announced politely. The select is disabled during a save.
- **After a save or stop,** the dialog scrolls to the top so that the message is seen.
- **Message region:** a second always-mounted `role="status"`, outside the shared/not-shared branches so it survives the switch. Place it under the dialog title so it is seen next to the new URL.
- **Focus after a save:** `Copy link`. Disabling the pressed button drops focus, so set it once `busy` is false.
- **Focus after a confirmation request:** the name select, scrolled into view. The warning is beside it, and a second Enter on the button cannot confirm by accident.
- **Focus after Stop sharing:** the name select. **After a field error:** that field. **After any other error:** the button that was pressed.
- Meaning never depends on colour: the bold first sentence and the button label both say the link changes. Amber-200 and emerald-200 on the slate-900/950 backgrounds are well above 4.5:1.
- At phone width the buttons already wrap, and the warning may be scrolled out of view at the submit button, so the changed label is required.

## Feature Flag / Env
None. The existing `jobReady.reportCard` flag still applies.

## Commands
Existing commands from CLAUDE.md. `npx tsc --noEmit` is clean on the base commit. No linter. Per package: `npm test -- <files>`; the full suite, build and end-to-end check run once after both packages are done.

## Risks
- **Link and format.** A card is served only when its link fits its name format; otherwise the owner saves once to turn sharing back on.
- **Shared networks.** People behind one public IP share the 10 per hour signup and reset limits. Without `x-forwarded-for` (some non-Vercel hosting) all requests share the `unknown` counter.
- **Image load.** The image is drawn for each request; the 120 per minute per IP limit still applies.
- **Rollback.** The previous version ignores the new field, so code can be rolled back without a data change.
