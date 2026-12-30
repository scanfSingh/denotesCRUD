# Design: sign-in-hardening

Screens and texts are in `ux.md`, criteria in `proposal.md`. This file fixes modules, signatures, data and order of work.

## Approach

`lib/auth.ts` and `app/actions.ts` keep the entry points and only call small modules in `lib/account` and `lib/security`. Data stays in `users`, `passwordResets` and `auth_rate_limits`: no new collection, dependency, environment variable or flag.

Properties the design relies on:
- **One condition, one update.** Using a link, refreshing it, and converting an account are each a single conditional update. When two requests meet, one matches and the other reads the new state.
- **One lookup.** Sign-in, sign-up, resend, reset and Google find an account through the same function, with one query whatever the result.
- **`_id` is always unique.** New counters and reservations use their key as `_id`, so they are exact without creating a unique index.

Rejected: a unique index on `users.email` (cannot be created over existing duplicates, and does not cover letter case); a separate collection for reservations (the existing store already has expiry and a data-map entry); a signed link without stored state (could not be used once or replaced).

## Modules

| File | Part | Content |
|---|---|---|
| `lib/security/clientIp.ts` | 1 | `clientIp(headers: { get(name: string): string \| null } \| null \| undefined): string \| null`: first `x-forwarded-for` entry, trimmed, or null. `withinMailLimits` uses `clientIp(h) ?? "unknown"` (same keys as today) |
| `lib/security/addressKey.ts` | 1 | `foldAddress(v)`: `v.replace(/[A-Z]/g, (c) => c.toLowerCase())`, no trim. `sha256Hex(v)`. `addressKey(v) = sha256Hex(foldAddress(v))` |
| `lib/security/authRateLimit.ts` | 1 | Additions below; `consumeAuthLimit`, `hashKey` and their callers unchanged |
| `lib/security/passwordAttempts.ts` | 1 | Limits, known sources, in-process counter |
| `lib/account/passwordRules.ts` | 2 | Client-safe. `signupPasswordError(p): string \| null` with the four texts of ux.md section 4. Part 3 adds `resetPasswordError(p)`: today's rule `p.trim().length < 6`, text "Password must be at least 6 characters long" |
| `lib/account/findByAddress.ts` | 2 | Address resolver |
| `lib/account/createAccount.ts` | 2, 5 | The only place that inserts into `users`. Part 5 adds the reservation inside it |
| `lib/account/confirmation.ts` | 2 | Confirmation links, confirming, invites on confirmation |
| `lib/account/googleAccount.ts` | 2 | Account work of a Google sign-in, moved out of `lib/auth.ts` |
| `app/account-link-actions.ts` | 2, 3 | `"use server"`: the actions of the two link pages |
| `lib/account/passwordReset.ts` | 3 | Reset links and the reset itself |
| `lib/analytics/cleanEventUrl.ts` | 4 | Pure function |
| `scripts/report-duplicate-emails.js` | 5 | Read-only report |

## Data

`users`: `verificationTokenHash` (sha256 hex) and `verificationTokenExpiry`. The earlier field `verificationToken` is read until it expires. An account from sign-up has no `password` until it is confirmed.
`passwordResets`: `{ userId, tokenHash, expiresAt, createdAt, used, usedAt? }`.

`auth_rate_limits`: new documents have `_id` equal to `key` (the existing unique index on `key` stays). `A` = `addressKey(address)`, `U` = `sha256Hex(userId)`, `S` = `sha256Hex(ip ?? "unknown")`:

| `_id` and `key` | Other fields | Expires |
|---|---|---|
| `pw:signin:source:<A>:<S>`, `pw:signin:total:<A>` | `count`, `windowStart` | 15 min |
| `pw:profile:source:<U>:<S>`, `pw:profile:total:<U>` | same | 15 min |
| `pw:known:<A>:<S>` | none | 30 days, renewed on each success |
| `account-claim:<A>` (part 5) | `userId: ObjectId` | 15 min, renewed on each use |

`APP_INDEXES` gains `{ collection: "users", keys: { email: 1 } }`, not unique. Equal addresses keep insertion order in it, as in today's lookup.

## Part 1: password attempts

### Store (`authRateLimit.ts`)
```ts
/** The shared store. Requests the indexes without waiting: documents keyed by `_id` do not depend on them. */
export async function getAuthStore(): Promise<Collection<AuthStoreDoc>>
/** Counts one use. True within the limit. Throws when the store cannot be used. */
export async function countAttempt(key: string, limit: number, windowMs: number): Promise<boolean>
```
`countAttempt` uses the same two steps as `consumeAuthLimit` (reset an ended window, then `$inc` with upsert, one retry on 11000), with the filter `{ _id: key }` and `key` in `$setOnInsert`. Share the steps in one private function. Throwing means "unavailable" and `false` means "limited"; `consumeAuthLimit` keeps turning both into `allowed: false`. A failed index request is swallowed there and repeated by the next call.

### Attempts (`passwordAttempts.ts`)
```ts
export const PASSWORD_LIMITS = { perSource: 10, total: 100, windowMs: 15 * 60_000, knownMs: 30 * 24 * 60 * 60_000 };
export type PasswordCheck =
  | { kind: "signin"; address: string }
  | { kind: "profile"; userId: string; address: string };
export async function allowPasswordAttempt(check: PasswordCheck, ip: string | null): Promise<boolean>; // never throws
export async function passwordAccepted(who: { userId: string; address: string }, ip: string | null): Promise<void>; // never throws
export function resetPasswordAttemptsForTests(): void;
```
`allowPasswordAttempt`:
1. Count the source key. Over 10: return false; the total is not counted.
2. Read the known-source record (`expiresAt > now`). Found: return true.
3. Count the total key. Return whether it is within 100.
4. If any step throws: log the operation and error name only, then repeat the decision with the in-process counter. The known-source record is still read, and a failed read means "not known".

In-process counter: `Map<key, { count, resetAt }>`, same keys, limits and window, at most 5,000 entries (drop ended windows first, then the oldest). The next call tries the shared store first, so shared counting resumes by itself.

`passwordAccepted` removes both source counters (`signin` by address, `profile` by user id) from the store and the map, and upserts the known-source record. No IP means no known-source record. Total counters are not touched. Failures are logged and ignored.

### Sign-in (`authorize(credentials, request)`)
next-auth beta.32 passes a `Request` with the original headers, and puts the `code` of any `CredentialsSignin` subclass in the result the client reads, as the two existing codes do. Tests call `authorize` without a request, so use `request?.headers`.

1. Address and password must be non-empty strings, address at most 1,024 characters; otherwise null. No parser and no trim.
2. `allowPasswordAttempt({ kind: "signin", address }, clientIp(request?.headers))`. False: throw `TooManyAttemptsError` (`code = "too_many_attempts"`).
3. Find the account (part 1: `findOne` as today; part 3: `findByAddress`).
4. One `bcrypt.compare`, with the stored hash or with `NO_PASSWORD_HASH`, a constant cost-10 hash of a random value. The result counts only if the account has a password. Otherwise null.
5. Deleting, then `emailVerified !== true`: as today.
6. `await passwordAccepted(...)` with the stored address; return the user as today.

The `catch` rethrows any `CredentialsSignin`; everything else is logged and gives null.

### Profile (`updateUserProfile`, only with `newPassword`)
Current password required (as today), read the user, no `password` field: `code: "no-password"`. Then `allowPasswordAttempt({ kind: "profile", userId, address: user.email }, ip)`, refused: `code: "limited"`. Then compare and `passwordAccepted`. Nothing, including the name, is saved on any refusal. Failure type: `{ success: false; error: string; code?: "limited" | "no-password" }`, with the full sentences of ux.md section 8 in `error`; the page adds the link by `code`.

## Part 2: confirmation

### Finding an account (`findByAddress.ts`)
```ts
export interface AddressMatch { user: WithId<Document> | null; exact: boolean; ambiguous: boolean }
export async function findByAddress(db: Db, typed: string): Promise<AddressMatch>
```
One query: `find({ email: { $regex: "^" + escaped + "$", $options: "i" } })`. It contains every exact match, so no second query is needed. Then in JS, keeping the returned order:
1. Rows with `email === typed`: first with `emailVerified === true`, else first. `exact: true`.
2. Otherwise rows with `foldAddress(email) === foldAddress(typed)`:
   a. one is being deleted: that one (as today for sign-up and Google);
   b. exactly one is confirmed: that one;
   c. exactly one row: that one;
   d. several: `user: null, ambiguous: true`.

### Creating an account (`createAccount.ts`)
```ts
export async function createAccount(db: Db, email: string, fields: Document,
  mayCreate: (m: AddressMatch) => boolean): Promise<{ created: WithId<Document> } | { created: null; match: AddressMatch }>
```
Look up; if `mayCreate(match)` is false, return the match. Else insert. On 11000 look up again and return that match; if it has no user, throw. (Part 5 adds steps around this; the signature stays.)

### Links (`confirmation.ts`)
```ts
export function newConfirmationLink(): { token: string; fields: { verificationTokenHash: string; verificationTokenExpiry: Date } }; // 32 random bytes as hex, 24 h
export async function replaceConfirmationLink(db: Db, userId: ObjectId, invite?: { pendingInviteHash: string | null }): Promise<string | null>;
export type LinkCheck = { status: "ready"; email: string } | { status: "invalid" } | { status: "deleting" };
export async function checkConfirmation(db: Db, token: unknown): Promise<LinkCheck>;
export type ConfirmOutcome = { status: "confirmed"; email: string } | { status: "password"; error: string } | { status: "invalid" } | { status: "deleting" };
export async function confirmAccount(db: Db, token: unknown, password: unknown, ip: string | null): Promise<ConfirmOutcome>;
export const VERIFICATION_FIELDS: { verificationToken: ""; verificationTokenHash: ""; verificationTokenExpiry: "" }; // for $unset
export async function redeemInvitesOnConfirm(db: Db, user: WithId<Document>): Promise<void>; // today's code from the route; never throws
```
- `replaceConfirmationLink`: one update on `{ _id, emailVerified: { $ne: true }, ...NOT_DELETING }`, sets the new fields, unsets `verificationToken`. `invite`, from a new sign-up, replaces the stored invite or removes it when null. Null when nothing matched.
- Link filter: `{ $or: [{ verificationTokenHash: sha256Hex(token) }, { verificationToken: token }], verificationTokenExpiry: { $gt: now }, emailVerified: { $ne: true } }`. The token must match `/^[0-9a-f]{64}$/`, otherwise "invalid" without a query. The legacy branch reads only the old field, so a stored hash is never a link.
- `checkConfirmation`: read by the filter; none: invalid; deleting: deleting; another account with exactly the same address and `emailVerified: true`: invalid.
- `confirmAccount`, in order: password rule; `checkConfirmation`; hash (cost 10); one `findOneAndUpdate` on `{ _id, ...linkFilter, ...NOT_DELETING }` that sets `password`, `emailVerified: true`, `emailVerifiedAt`, `updatedAt` and unsets `VERIFICATION_FIELDS`; null: invalid; `redeemInvitesOnConfirm`; `passwordAccepted`; confirmed with the stored address.

### Actions
```ts
// app/account-link-actions.ts. Arguments are unknown at run time. An exception is logged and gives "failed".
export async function checkConfirmationLink(token: string): Promise<LinkCheck | { status: "failed" }>;
export async function confirmAccountAction(token: string, password: string): Promise<ConfirmOutcome | { status: "failed" }>;
export async function checkResetLink(token: string): Promise<{ status: "ready" | "invalid" | "failed" }>; // part 3
```
**`registerUser`** (same file, name and result type; a `password` field is ignored; empty address: "Email is required"):
1. Parse, limits (unchanged), `resolveUsableInviteHash`, `newConfirmationLink`.
2. `createAccount(db, email, { name, emailVerified: false, createdAt, ...link.fields, pendingInviteHash? }, (m) => !m.user && !m.ambiguous)`.
3. Exactly one email in every case:

| Result | Email | To |
|---|---|---|
| Created (also `trackEvent`) | confirmation | typed address |
| Ambiguous | account exists | typed address |
| Being deleted (also resume) | deletion in progress | stored address |
| `emailVerified === true` | account exists | stored address |
| Other | `replaceConfirmationLink`, then confirmation. Null (confirmed meanwhile): account exists | stored address |

**`resendVerificationEmail`**: in `after()`: `findByAddress`; no user, confirmed or deleting: nothing; else `replaceConfirmationLink` and send to the stored address.

**`GET /api/auth/verify-email`**: no database. Redirects to `/verify-email`, with `?token=` (encoded) when present. `sendVerificationEmail` links to `/verify-email?token=` directly.

### Google (`googleAccount.ts`)
```ts
export interface GoogleProfile { email: string; name?: string | null; image?: string | null; providerAccountId: string }
export async function resolveGoogleAccount(db: Db, g: GoogleProfile): Promise<{ status: "ok"; userId: string; } | { status: "deleting"; userId: ObjectId }>
```
`callbacks.signIn` maps "deleting" to today's redirect and an exception to `false`; a missing address gives `false`. Session, last login and invites stay as they are. At most three rounds of:
1. `findByAddress(g.email)`. Deleting: return.
2. **No user**: `createAccount(..., (m) => !m.user)`. Created: done. Otherwise next round. (Ambiguous creates an account with Google's exact spelling, as today.)
3. **Waiting** (`emailVerified !== true` and `provider == null`):
   - **Without a password**: delete its `passwordResets`, then one update on `{ _id, emailVerified: { $ne: true }, provider: null, ...NOT_DELETING }` that sets Google's name, image, provider, providerId and the confirmed fields, and unsets `VERIFICATION_FIELDS`, `pendingInviteHash` and `password`. Same id, stored address kept. No match: next round.
   - **With a password**: replaced by a new account as today. `deleteOne` with the same conditions; no match: next round. Then today's clean-up, then `createAccount` with `(m) => !m.exact`, so another account in a different letter case is not used. Not created: next round.
4. **Any other**: id, name and data stay.
   - **Confirmed**: add the provider and image if there is no provider, on `{ _id, ...NOT_DELETING }`. The password stays.
   - **Not confirmed, with a provider**: delete its `passwordResets`, then one update on `{ _id, emailVerified: { $ne: true }, ...NOT_DELETING }` that confirms it and unsets `VERIFICATION_FIELDS`, `pendingInviteHash` and `password`. A password can be added through a reset link.
   - No match: next round.

After three rounds: throw. `trackEvent("signup")` only when an account was inserted.

An account with a provider that is not confirmed is never replaced, but resend, confirm and reset still work for it.

### Page
`/verify-email` (client component in `Suspense`; `layout.tsx` with the title and `robots: { index: false }`).
- `app/components/auth/useLinkToken.ts`: `useLinkToken(): string | null` reads `token` once into state, then `history.replaceState(null, "", location.pathname)` in an effect. Later URL changes do not change its value.
- `app/components/auth/LinkCheck.tsx`: `LinkLoading`, `LinkCheckFailed({ unreachable, onRetry })`. Part 3 reuses both files.
- After "confirmed": `signIn("credentials", { email, password, redirect: false, callbackUrl: "/" })` with the returned address. Success: `router.replace("/")` and `router.refresh()`. Error, no result or exception: `signOut({ redirect: false, callbackUrl: "/login" })` (failure ignored), then `router.replace("/login?verified=true")`.

## Part 3: reset

```ts
// lib/account/passwordReset.ts
export async function createResetLink(db: Db, userId: ObjectId): Promise<string>; // token; 1 h
export async function isResetLinkUsable(db: Db, token: unknown): Promise<boolean>; // open link, account exists and is not being deleted
export async function resetWithLink(db: Db, token: unknown, password: string, ip: string | null): Promise<boolean>;
// app/actions.ts
requestPasswordReset(email: string): Promise<{ success: true; message: string } | { success: false; error: string }>
resetPassword(token: string, newPassword: string): Promise<{ success: true; message: string } | { success: false; reason: "password" | "invalid" | "failed"; error: string }>
```
**Request**: validate, limits (unchanged), reply with the one fixed text. In `after()`: `findByAddress`; no user or deleting: nothing; `createResetLink`; send to the stored address. A failed send is logged.

**Reset** (`resetPassword` checks the rule, then calls `resetWithLink`):
1. `isResetLinkUsable`, so an unusable link costs no hash. Hash the password exactly as typed.
2. Claim: `findOneAndUpdate({ tokenHash, used: false, expiresAt: { $gt: now } }, { $set: { used: true, usedAt } })`. Null: invalid.
3. Update on `{ _id, emailVerified: { $ne: true }, ...NOT_DELETING }`: password, confirmed fields, unset `VERIFICATION_FIELDS`. Matched: the account is confirmed too, so call `redeemInvitesOnConfirm`.
4. Not matched: update `{ _id, ...NOT_DELETING }` with the password only. Not matched: invalid.
5. Mark the user's other open links used. `passwordAccepted`.

If the database fails after step 2 the link is used up; the page shows the general error and a new link can be requested.

`authorize` switches to `findByAddress`. The sign-in form checks only for non-empty fields.

## Part 4: addresses in analytics and referrers

`cleanEventUrl(url: string): string | null`:
- Not parseable, or a path that cannot be decoded: null (the event is dropped).
- Decoded path (compared without letter case or trailing slash) is `/reset-password`, `/verify-email` or `/api/auth/verify-email`: origin and that path, no query or hash.
- `/invite/<anything>`: origin and `/invite/[token]`, no query or hash.
- `/login` with an `invite` parameter, or a `next` that contains `/invite/`: origin and `/login`, no query or hash.
- Anything else: the input string, unchanged.

`app/components/SiteAnalytics.tsx` (client component): `<Analytics beforeSend={...} />` with a function defined outside the component, returning `{ ...event, url }` or null. `app/layout.tsx` renders it instead of `<Analytics />`, because a server component cannot pass a function.

`next.config.js`: `Referrer-Policy: strict-origin` in the one existing rule, which also covers route handlers and redirects. The `Origin` header is still sent, so server actions and sign-in posts work. The invite page keeps its own stricter tag.

`next-auth/react` uses the current address when a call has no target, so the password sign-in on `/login` gets `callbackUrl: returnTo`, like Google already has.

## Part 5: one address, one account

Inside `createAccount`:
1. **Reserve**: `findOneAndUpdate({ _id: "account-claim:" + A }, { $set: { expiresAt: now + 15 min }, $setOnInsert: { key, userId: new ObjectId() } }, { upsert: true, returnDocument: "after" })`, one retry on 11000.
2. **Look up**, always after step 1. `mayCreate` false: go to 4 and return the match.
3. **Insert** with `_id` = the reserved id. 11000: look up again. Any other error: throw and keep the reservation, so a retry uses the same id.
4. **Release**, after an insert or when the match is exact: `deleteOne({ _id, userId: reservedId })`, best effort. Otherwise the reservation stays until it expires.

Why there is one account: requests holding the same reservation insert the same `_id`, so one succeeds. A reservation is released only after an account with exactly this address is visible, so a request that reserves later finds that account in step 2. `expiresAt` is renewed on each use, so a reservation in use does not expire (a request lasts at most 60 s). Letter case is folded in the key, so spellings that differ only in case share it.

If the reservation cannot be stored, no account is created: sign-up shows its form error and a first Google sign-in is refused. Existing accounts do not reach this code.

`npm run users:duplicate-emails`: `scripts/report-duplicate-emails.js`, modelled on `report-self-friendships.js`. Exports `findDuplicateEmails(users): { same: string[][]; caseOnly: string[][] }` and `formatReport(report)`. `same`: ids of accounts with exactly one spelling. `caseOnly`: ids of all accounts in a folded group with more than one spelling. Reads `users` with `{ email: 1 }`; no write calls; prints ids and counts; exit code 1 without `MONGODB_URI` or on a read error, printing the error name only.

## Other files
- **Part 1**: `lib/account/dataMap.ts` (`KEPT` text: counters expire within about an hour, known sources after 30 days), `app/privacy/page.tsx`: "Security records that limit repeated requests and remember connections where your password was accepted. They hold one-way codes of your email address, account id or IP address. Counters expire on their own after about an hour, remembered connections after 30 days." `SECURITY_NOTES.md`.
- **Part 2**: `lib/email.ts` (ux.md section 9), `app/robots.ts` (`/verify-email`), `EMAIL_SETUP.md` (title, confirmation link), `INVITES_SETUP.md` (where invites are redeemed), `docs/LLD.md` (flow), `SECURITY_NOTES.md`: rewrite the section "Verified sign-in ..." with a neutral heading, "Sign-in, confirmation and Google", and current behaviour only.
- **Part 3**: `SECURITY_NOTES.md`, `EMAIL_SETUP.md`, `docs/LLD.md` (reset flow).
- **Part 4**: `SECURITY_NOTES.md` (header line), `app/privacy/page.tsx`: Analytics receives "the page address without the codes in emailed and invite links, the site you came from, ...".
- **Part 5**: `package.json`, `.claude/skills/denotes-project/SKILL.md` (command, new modules), `SECURITY_NOTES.md`.

Documents, comments, test titles and commit messages say what the app does, in neutral words.

## Not done
No change to stored addresses, existing duplicates or old reset records; no change to the account-deletion password check, `parseSingleEmail`, `hashKey` or the mail limits; no index on token fields.

## Risks
- **Account data**: existing confirmed accounts are changed only by their own sign-in, reset or Google link. No migration.
- **Release moment**: a sign-up form open in a browser calls the action by its build id. It works when the host still serves that id; otherwise the form shows "Couldn't reach the server" and a reload fixes it. Keep the file and the export name.
- **Index**: if the database already has a different index on `email`, creating this one is logged and skipped; everything still works.
- **Lookup cost**: the lookup scans the `email` index, not the documents. Fine at the present size; a stored folded address would be the next step.
- **Forwarded address**: the source is correct where the host sets `x-forwarded-for`, as Vercel does.
- **Google**: the real round trip, mail and analytics can only be checked after release (proposal, assumption 12).
