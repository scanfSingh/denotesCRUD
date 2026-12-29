# Design: first-ten-minutes

## UX

Existing look throughout: login keeps its classes, home and admin keep the slate/indigo cards. No new colours or components. Text in quotes or code style is exact. `{address}`, `{done}` and `{total}` are placeholders.

### 1. Flows

- **New visitor:** "Get started" → create-account form → inbox screen → link in the email → sign in → return address or home.
- **Has an account:** "Sign in" → sign-in form → return address or home. The wrong form is one click away; an accidental second sign-up leads back to sign-in or reset.
- **First CV:** upload → topics created → summary prepared → summary shown. Every stop offers "Try again" or "Retry" in the card.

### 2. Login page (`app/login/page.tsx`)

Order on the page is unchanged: heading, switch line, invite note, message box, fields, main button, Google. While the page works out which form to show, keep the neutral `LoginFormFallback`; never show the other form first.

| | Sign in | Create account |
|---|---|---|
| Heading | "Sign in to your account" | "Create a new account" |
| Switch line | "Or **create a new account**" | "Already have an account? **sign in**" |
| Fields | Email address, Password, "Forgot password?" | Full Name (Optional), Email address, Password with its existing hint |
| Buttons | "Sign in", "Sign in with Google" | "Create account", "Sign up with Google" |

**Switching.** The switch button updates `mode` and keeps the invite and return address. It drops `verified` and `error`, so an old message does not come back. Replace the history entry, so Back leaves the login page. As today, it clears the fields and messages; it also clears the resend offer. Focus stays on the switch button.

**Invite.** Both forms show "You've been invited to denotes. Sign up or log in to connect." A malformed invite shows no note and no error. The inbox screen does not show the note; the invite is still kept.

| State | What the user sees |
|---|---|
| Submitting | Main button disabled, spinner, "Please wait...". The switch button and Google are disabled until it ends. |
| Google in progress | "Connecting...", with the main and switch buttons disabled. |
| Field errors | Existing texts under each field. Focus moves to the first field with an error. |
| Wrong details | "Invalid email or password" |
| Not confirmed yet | "Please verify your email first" and "Resend verification email" |
| Too many sign-ups | "Too many requests. Please try again later." Typed values stay. |
| Server error on sign-up | "Something went wrong and we couldn't sign you up. Please try again." (replaces "Failed to register user") Typed values stay. |
| Sign-in or sign-up call rejects | "Couldn't reach the server. Check your connection and try again." Buttons work again and typed values stay. |
| Google fails | "Failed to sign in with Google" |

**Resend from the sign-in error.** Running: "Sending...", disabled. Accepted: the red box is replaced by the green box with the resend text in section 3. Limited, failed or rejected: the red box shows the matching text from section 3 and keeps the button.

**Message boxes.** The `verified` and `error` link messages are unchanged. Error box `role="alert"`, success box `role="status"`. Remove `animate-pulse` from the success box: the text is now long enough that pulsing makes it hard to read. Link each field error with `aria-invalid` and `aria-describedby`.

### 3. Inbox screen

It replaces the form inside the same `max-w-md` column. **Every kind of account gets exactly this screen.** Copy, order and buttons depend only on whether the send succeeded and on what the user does next. Nothing on it may say that an account was created or already existed.

```
  Check your inbox                         h1, centred, focused
  We sent an email to
  name@example.com                         bold, wraps
  Open the link in it, then sign in.
  It can take a few minutes. ...
  [           Resend email            ]    full width
  (result of the resend)                   live region
  Signed up before? ... or reset it.
  Use a different email          Sign in   text buttons
```

| Part | Sent | Not sent |
|---|---|---|
| Heading | "Check your inbox" | "We couldn't send your email" |
| Body | "We sent an email to **{address}**. Open the link in it, then sign in." | Red box: "We couldn't send an email to **{address}** just now. Choose Resend email to try again. You don't need to fill in the form again." |
| Hint | "It can take a few minutes. If you can't see it, check your spam folder." | "When an email arrives, open the link in it, then sign in. Check your spam folder too." |
| "Resend email" style | Outline (the Google button's classes) | Main gradient button |
| Everyone | "Signed up before? Use your original password or reset it." ("reset it" links to `/forgot-password`), "Use a different email", "Sign in" | The same |

| Resend state | Button | Text under it |
|---|---|---|
| Idle | "Resend email" | Empty |
| In progress | "Sending...", spinner, disabled | Cleared, so a repeated result is announced again |
| Accepted | "Resend email" | Green box: "Request received. We send a new link only if this address is waiting to be confirmed. If nothing arrives in a few minutes, check spam or try again later." |
| Limited | "Resend email" | Red box: "Too many requests. Please try again later." |
| Failed (server) | "Resend email" | Red box: "Something went wrong. Please try again." |
| Call rejects | "Resend email" | Red box: "Couldn't reach the server. Check your connection and try again." |

After a resend the heading and body stay as they were: the app cannot say that a second email was sent.

| Action | Result | Focus |
|---|---|---|
| Screen opens | Form removed | Heading (`tabIndex={-1}`) |
| "Resend email" | Stays on the screen | Returns to the button when it ends, if the user has not moved on |
| "Use a different email" | Create-account form; name and address kept for correcting, password empty | Email field, text selected |
| "Sign in" | Sign-in form; address kept, password empty, `mode` removed | Password field |
| "Login" in the navigation; reload | Sign-in form; empty create-account form | Default |

- **Announcements:** the heading is read through focus. One `role="status"` region under the button is present from the start and holds every resend result. The not-sent box is not a second alert, because the heading already says it.
- **Keyboard order:** Resend email, reset it, Use a different email, Sign in. All use the existing focus ring; text buttons are at least 44 px high (`min-h-11`).
- **390 px:** one column with the page's `px-4`. The two text buttons may wrap onto two lines. A long address wraps anywhere and never scrolls sideways. At desktop width the column is the same, centred.
- **Colour (AA checked):** headings `text-gray-900 dark:text-white`; body `text-gray-700 dark:text-gray-300` (8.4:1 light, 12:1 dark); text buttons `text-blue-700 dark:text-blue-400` (5.4:1 and 7:1). Do not use `text-blue-600` or `text-gray-500` here: they fall to 4.2:1 and 3.9:1 on the darker end of the light background. Green and red boxes reuse the login boxes. Check the mono theme too.

**Verification banner** (`EmailVerificationBanner`). Same texts as the resend table; the button keeps "Resend Email" and "Sending...". The accepted text is long, so show the result on its own full-width line under the row, in a `bg-white rounded-lg px-3 py-2 text-sm` box with `text-gray-900` (errors `text-red-700`) and `role="status"`. Coloured text on the amber bar is not readable enough.

### 4. New email: "you already have an account"

Same layout as the password reset email. Greeting is "Hello,", with no name from the form or the account. No confirmation link and no account details.

**Subject:** "You already have an account - Denotes". **Header:** "You already have an account".

| Block | Text |
|---|---|
| Opening | "Hello," / "Someone used this email address to sign up for Denotes. It already has an account, so nothing has changed." |
| Button | "Sign in" → `{baseUrl}/login`, then "Or copy and paste this link into your browser:" and the address |
| Reset | "Forgot your password? Reset it here:" and `{baseUrl}/forgot-password` |
| Google | "If you normally sign in with Google, choose Sign in with Google on the sign-in page." |
| Closing | "If this wasn't you, you can ignore this email." / "This is an automated message, please do not reply to this email." |

The email is the same for password and Google accounts. Both addresses appear as visible text, because the plain-text version drops link targets. Button: white on solid `#764ba2` (6.4:1). Small print `#666` (5.5:1), not `#999`.

### 5. Home card (`JobReadyCard`, `ReadinessSummary`)

| State | Heading | Text | Controls |
|---|---|---|---|
| Uploading, planning | "Get job ready" | "Reading your CV and planning topics" (one state: upload and planning are one request) + "You can keep using Denotes while this finishes." | Bar at 15% |
| Creating | "Get job ready" | "Creating topics, {done} of {total}" + the same second line | Bar |
| Preparing summary | "How job-ready am I?" | "Preparing your readiness summary..." above the existing loading bars | None |
| Summary failed | "How job-ready am I?" | "Couldn't load your readiness summary." | "Retry", existing footer |
| Error part-way | "Get job ready" | The error from the server or connection, then "{done} of {total} topics created so far. They are saved." | "Try again", "Replace CV" |
| Stalled | "Get job ready" | "This is taking longer than expected. Try again to carry on from where it stopped." + the same saved line | "Try again", "Replace CV" |
| Done | "How job-ready am I?", or "CV topics ready" when there is no summary to show | Existing | Existing |
| Partial | "Get job ready" | "Created {done} of {total} topics. {failed} didn't finish." | Existing |
| Plan failed | "Get job ready" | "We saved your CV but couldn't reach the AI to plan your topics." | Existing |

- Leave out the "created so far" line when `{done}` is 0 or there is no total yet.
- "Creating" goes straight to "Preparing summary". Do not flash "CV topics ready" or figures from the earlier CV in between. If there turn out to be no CV topics, show "CV topics ready".
- After 15 seconds "Preparing" becomes "Summary failed". If the late answer then arrives, the summary replaces the message without moving focus.
- "Try again" returns to "Creating" at the current count, not at zero. "Retry" returns to "Preparing".
- A failed upload of a replacement CV keeps the earlier card, with the error in it, as today.
- **Announcements:** keep one `role="status"` region mounted in the card across creating, preparing and done, so changes are read. Done says "Your readiness summary is ready." Failed, stalled and part-way texts use `role="alert"`; do not repeat them in the status region.
- **Focus:** when an error or stalled state appears, focus "Try again" only if focus is inside the card or nowhere. The user may be typing elsewhere on the page. After "Try again" or "Retry", focus the card heading (`tabIndex={-1}`), because the button disappears.
- **Layout:** existing `sectionCls`, `primaryBtn` and `secondaryBtn`; errors `text-red-300`. Buttons wrap at 390 px.
- **Profile CV section:** on error part-way or stalled, show the same text with its existing "Try again" text button, and allow "Replace CV". It must not keep saying "Creating topics".

### 6. Admin

| Place | State | What shows |
|---|---|---|
| Growth funnel | Failed | Heading, then "Couldn't load the growth funnel. Reload the page to try again." in the existing admin error box (`border-red-400 bg-red-950 text-red-300`). No tables, counts or percentages. |
| Growth funnel | Zero | Existing tables with 0 users, and "n/a" where a percentage has no base. |
| Growth funnel | Off | "Analytics is off" |
| User details, "Last login" | Recorded | The date, in the same format as "Joined" |
| User details, "Last login" | Missing or not a valid date | "Not recorded" |

# Technical design

## Approach
No new route, collection, index, dependency, flag or environment variable. New files: a return-path helper, the inbox component and tests.

- **Part 1.** The login page takes its first form from `mode` in the URL, in the first render. Links only gain query parameters. The return address travels as `next` and passes one pure helper before every use.
- **Part 2.** `useCvUpload` reports the end of a run once. The card then calls the existing `readiness.reload()`. A stall timer and a readiness timeout are added where the requests are made.
- **Part 3.** `registerUser` does the same steps for every accepted request (one hash, one lookup, one send) and returns only whether the send succeeded. Resend checks its limits, schedules the rest with `after()` and replies.
- **Part 4.** One `trackEvent` call, a `failed` marker on the funnel view, and `lastLoginAt` written from NextAuth's `events.signIn`.

**Rejected:**
- *Form derived only from `useSearchParams`.* A click would wait for Next's URL transition. State that starts from the URL and follows later URL changes switches at once.
- *`callbackUrl` as the parameter name.* NextAuth adds that parameter to `/login` itself, with a full URL.
- *Watching the done count to refresh readiness.* "Replace CV" can end with the same count.
- *`lastLoginAt` in `authorize()` or the `signIn` callback.* That needs two places, and both run before sign-in is final. `events.signIn` runs once, after success, for both methods.

## Contracts: server (owner A)
```ts
// lib/security/returnPath.ts (new; pure, no server imports, used by the client)
export const RETURN_PARAM = "next";
/** Normalised in-app path with its query and hash, or "/" when not accepted. */
export function safeReturnPath(value: string | null | undefined): string;

// app/actions.ts
export type RegisterResult = { success: true; emailSent: boolean } | { success: false; error: string };
export async function registerUser(formData: FormData): Promise<RegisterResult>;
export type ResendResult = { success: true; message: string } | { success: false; error: string };
export async function resendVerificationEmail(email: string): Promise<ResendResult>;

// lib/email.ts
export async function sendAccountExistsEmail(email: string): Promise<boolean>;

// lib/analytics/funnel.ts
export interface FunnelView { enabled: boolean; windows: FunnelWindow[]; failed?: true }
export const FAILED_FUNNEL: FunnelView; // { enabled: true, windows: [], failed: true }
```
`needsVerification` and `message` leave `RegisterResult`; the login page is their only reader. `AdminUser.lastLoginAt?: Date` already exists and stays.

**`safeReturnPath`.** Return `/` unless the value is a string of 1 to 512 characters that starts with `/` and has no backslash or control character. Parse it with `new URL(value, "http://app.invalid")`; the origin must not change. Decode the pathname: it must not start with `//`, contain a backslash, or have `api` or `login` as its first segment (any case; `/apix` is fine). Return `pathname + search + hash`. Any exception gives `/`.

**`registerUser`**, in this order:
1. Validation, address parser and `withinMailLimits("signup")`, unchanged.
2. `bcrypt.hash` once, then connect, `resolveUsableInviteHash`, `findOne({ email })`.
3. No account: `insertOne` as today, then `void trackEvent(inserted?.insertedId?.toString(), "signup")` (an existing test pins this text). On error code 11000, read the account again and go to 4 or 5; if there is still none, throw.
4. Unconfirmed (`!emailVerified`, as today): save a new token, expiry and invite hash. Send `sendVerificationEmail`.
5. Confirmed: no write, `sendAccountExistsEmail(email)`.
6. Return `{ success: true, emailSent }`. `emailSent` is true only when the helper returned `true`. A helper that throws is logged and gives `false`.

Any exception before the send gives "Something went wrong and we couldn't sign you up. Please try again."

**`resendVerificationEmail`.** Parser and `withinMailLimits("resend")` as today. Then `after(async () => { lookup, save token, send })` with its own try/catch and `logError`, and return the accepted text of AC-3.9 as `message`. The reply does not wait for the send. An exception before or in scheduling returns "Something went wrong. Please try again."; no lookup has happened by then. The code comment only says that the reply does not wait for the send.

**`sendAccountExistsEmail`.** UX section 4, through `sendEmail`. `baseUrl` as in `sendVerificationEmail`.

**Funnel.** The `catch` in `loadFunnel` calls `logError("lib/analytics/funnel", error, { operation: "loadFunnel" })` and returns `FAILED_FUNNEL`. `app/admin/page.tsx` and `data.ts` need no change.

**Interview start.** `void trackEvent(userId, "cv_uploaded")` directly after `saveUserResume`, the same pattern as the home route. The upsert on user and event name counts a user once.

**Last login** (`lib/auth.ts`).
```ts
events: { signIn({ user }: any) { scheduleLastLogin(user?.id); } }
```
`scheduleLastLogin` takes the time, then calls `after()` with a callback that does `users.updateOne({ _id: new ObjectId(id) }, { $set: { lastLoginAt } })`, without upsert. One try/catch around `after()` and one inside the callback, both with `logError`. It returns nothing and awaits nothing.
Checked in the installed `@auth/core`: without an adapter, the user object that the `signIn` callback changed is the one passed to `events.signIn`, so `user.id` is the Mongo id for Google too, including a newly created document. Refused sign-ins never reach the event.

## Contracts: client (owner B)
**Links.** Sign-up on `GuestHome`: `/login?mode=signup`. `MockInterviewLanding`: `/login?mode=signup&next=%2Fmock-interview` and `/login?next=%2Fmock-interview`. Every other link stays `/login`.

**`app/login/page.tsx`**
- `returnTo = safeReturnPath(searchParams.get(RETURN_PARAM))`, used in `router.push`, `signIn("google", { callbackUrl: returnTo })` and the signed-in `router.replace`.
- `LoginContent` now reads the search parameters, so `LoginPage` wraps it in `<Suspense fallback={<AuthLoader />}>`. Without that the production build fails.
- `mode` state starts from the URL (`signup` or anything else). When the URL mode later changes and differs from the state (a followed `/login` link), switch and clear fields, messages and inbox. Do this during render, not in an effect.
- Switching sets the state and calls `window.history.replaceState(null, "", href)`, which Next keeps in step with `useSearchParams`. `href` is the current query without `verified` and `error`, with `mode=signup` or no `mode`.
- After an accepted sign-up set `inbox = { email, emailSent }` with the typed address, trimmed. A sign-up reply that arrives after the user left the form is ignored (attempt counter).
- Wrap both submits in try/catch. NextAuth's `signIn` may also resolve to `undefined` when it cannot reach the server: treat this as a rejected call, never as success.

```ts
// app/login/InboxScreen.tsx (new); calls resendVerificationEmail itself and shows result.message or result.error
interface InboxScreenProps { email: string; emailSent: boolean; onUseDifferentEmail(): void; onSignIn(): void }

// app/components/home/useCvUpload.ts
export const STALL_MS = 180_000;
export function useCvUpload(
  initial: JobReadyView | null,
  onChange?: (view: JobReadyView) => void,
  /** Once per run of this page that ends "done" or "partial", in the same tick as onChange. */
  onFinished?: (view: JobReadyView) => void
): { /* as today, plus */ stalled: boolean };

// app/components/home/useHomeData.ts
export const READINESS_TIMEOUT_MS = 15_000; // useSection gets an optional reload timeout; only readiness sets it
```

**`useCvUpload`**
- Each upload or loop has a run number and an `AbortController`. After every `await`, a run that is no longer current stops without touching state.
- One timer of `STALL_MS` starts with the run and restarts only when `status|done|failed` changes. When it fires in the loop: end the run, abort the request, `phase = "idle"`, `stalled = true`. When it fires during the upload itself there may be no plan yet: abort and show the existing connection error.
- `upload`, `retry` and `start` clear `stalled`. `retry` calls the generate route again, which continues the saved plan.
- `onFinished` also fires when the upload reply is already "done". It never fires for a view that was loaded as done.

**`JobReadyCard`**
- `stopped = phase === "idle" && (stalled || (active && error))`; `working = busy || (active && !stopped)`. Show the stopped state before all others; its text is `error ?? stalled text`.
- `onFinished`: when "done" and the summary is on, call `readiness.reload()` **first**, then `onTopicsChanged()`. This replaces the `notifiedRef` effect. The status changes to "loading" in the same render as "done", so old figures never show.
- Put the state branches in one function and wrap the result in one `div` with the permanent `role="status"` line. No card, no wrapper. Announce "Your readiness summary is ready." only after a run or Retry on this page.

**`useSection` timeout.** After the timeout the status becomes "error" if that run is still current. The run number does not change, so a late answer still lands.

**`CvSection`** uses the same `stopped` rule. **`FunnelSection`** checks `enabled`, then `failed`. **`UserDetailsPanel`** shows "Not recorded" for a missing or invalid date and otherwise `formatJoined`.

## Impacted Files
| Part | Owner A | Owner B |
|---|---|---|
| 1 | `lib/security/returnPath.ts` (new) | `app/components/home/GuestHome.tsx`, `app/components/mockInterview/MockInterviewLanding.tsx`, `app/login/page.tsx` |
| 2 | - | `useCvUpload.ts`, `cvStopped.ts` (new), `useHomeData.ts`, `JobReadyCard.tsx`, `ReadinessSummary.tsx` (all in `app/components/home/`), `app/profile/CvSection.tsx` |
| 3 | `app/actions.ts`, `lib/email.ts`, `SECURITY_NOTES.md` | `app/login/page.tsx`, `app/login/InboxScreen.tsx` (new), `app/components/EmailVerificationBanner.tsx` |
| 4 | `lib/auth.ts`, `lib/analytics/funnel.ts`, `app/api/interview/start/route.ts` | `app/admin/components/FunnelSection.tsx`, `app/admin/components/UserDetailsPanel.tsx` |

Tests are listed in `test.md`. Three suites that load `app/actions.ts` (`topic-actions.sanitize`, `actions.error-logging`, `actions.deleteTopic-tombstone`) now run in the Node test environment, because it imports `next/server`. `Navigation.tsx` and `SignedInHome.tsx` do not change.

## Commands
`npm ci`; `npm run dev`; `npx tsc --noEmit`; `npm test -- <path>`; `npm run build`. There is no linter. Before this change, the login, sign-up, resend, analytics and CV upload suites pass (9 suites, 69 tests). The full suite and the build were not run for this design.

## Risks
- **Readiness request that never answers.** Next runs the server actions of a page one after another. The message and Retry appear after 15 seconds, but a retried request starts only when the first one ends, at the latest at the platform's time limit. A separate route would avoid this; it is not worth a second path to the same data.
- **Simultaneous first sign-ups.** The repo creates no unique index on `users.email`, so two at the same moment can still store two accounts, as today. Adding the index needs a check of existing data and is out of scope. Step 3 already handles an index that exists.
- **Work after the reply.** `after()` runs within the platform's time limit for the request. If it is cut off, a login date or a resent link is lost; the user can resend. Real mail and Google are checked by the owner after release.
- **Slow uploads.** An upload that takes over 3 minutes is stopped. The file limit is 5 MB.
- **Open pages during the release.** An older login page shows its earlier success text for the new sign-up reply until it is reloaded.
- **Rollback.** Revert the commits. `lastLoginAt` can stay; earlier code reads it already.
