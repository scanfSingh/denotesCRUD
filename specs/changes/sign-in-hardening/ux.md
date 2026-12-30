# UX: sign-in-hardening

Extends the login, inbox, forgot, reset and Profile screens, and adds `/verify-email`. No new tokens or dependency. Where this differs from `proposal.md`, the proposal wins. `{…}` is filled in at run time.

## 1. Shared rules
- **Components**: `MessageBox`, `PRIMARY_BUTTON`, `OUTLINE_BUTTON`, `Spinner` and `TEXT_BUTTON` from `InboxScreen.tsx` (export `TEXT_BUTTON`). Fields use the login field classes. `/forgot-password` and `/reset-password` use the shared boxes and buttons too, and keep their own field style and background.
- **Layout**: one column, `max-w-md w-full`, `px-4`, the same at 390 px and desktop. `/verify-email` uses the login background and `Navigation`. Addresses are bold with `[overflow-wrap:anywhere]`. No sideways scrolling at 390 px.
- **Contrast (AA)** for text placed on the page background: hints `text-xs text-gray-600 dark:text-gray-400`; links `text-blue-700 dark:text-blue-400`, underlined inside sentences; field errors `text-red-700 dark:text-red-400`. Apply to the texts this change adds or edits.
- **Field errors**: under the field, linked with `aria-describedby` beside the hint, plus `aria-invalid`. Focus goes to the first wrong field.
- **Messages**: `role="alert"` for errors, `role="status"` for success. Exception: a message that contains a link or button is wrapped in a `tabIndex={-1}` element that takes focus and has no role, so it scrolls into view, is read once, and Tab reaches its action next.
- **Screen changes** (the form is replaced): focus the new h1 (`tabIndex={-1}`), as on the inbox screen. No extra announcement.
- **Busy**: button disabled, `Spinner` plus the text given here. Fields keep their text. When it ends without a screen change, focus never stays on the page body.
- **No reply from the server**, on every form: `UNREACHABLE`, "Couldn't reach the server. Check your connection and try again." The form stays filled in and the button works again.

## 2. Sign-up form
```
Create a new account                     h1
Already have an account? sign in
[invite note]
Full Name (Optional)  [______________]
Email address *       [______________]
We'll email you a link. Open it to confirm your address
and choose a password.                   hint
[ Create account ]
--- Or continue with ---
[ Sign up with Google ]
How denotes handles your data
```
There is no password field. The hint is linked to the email field and stays visible beside an error. Add `autoComplete="name"` to the name field. Busy: "Please wait...". Errors keep their texts: "Email is required", "Please enter a valid email address", "Too many requests. Please try again later.", "Something went wrong and we couldn't sign you up. Please try again."

## 3. Inbox screen
Same layout, focus and resend. It is the same for every address. Changed texts:

| Place | Text |
|---|---|
| Sent | "We sent an email to {address}. Open the link in it, then choose your password." |
| Not sent, second paragraph | "When an email arrives, open the link in it, then choose your password. Check your spam folder too." |
| Above the bottom links | "Already have an account? Use your existing password or reset it." ("reset it" links to `/forgot-password`) |

## 4. `/verify-email`
Tab title "Confirm your email". The token is read once, kept in memory and removed from the address bar; that removal must not switch the screen to "no link". The page is the same for signed-in visitors and does not redirect them.

### Ready
```
Choose your password                     h1, focused
For {address}. This confirms your email address.
Password  [______________________]
Must be at least 8 characters with one uppercase
letter and one number                    hint
[ ] Show password
[ Confirm and sign in ]
Didn't sign up? Close this page and nothing changes.
```
- One password field, `autoComplete="new-password"`. Because it is entered once, it has **Show password**: a native checkbox under the hint, in a label at least 44 px high. It is off at first, and the field returns to `type="password"` on submit.
- Before it, for password managers: `<input type="email" name="username" autoComplete="username" readOnly tabIndex={-1} aria-hidden="true" className="sr-only">` with the address as its value.
- Do not focus the password field on load, so a phone keyboard does not cover the page.
- The password is saved exactly as typed.

### States
| State | Shows |
|---|---|
| Loading | `Spinner` and "Checking your link..." (`role="status"`) |
| Rule error | Under the field, replacing the hint, one at a time: "Password is required", "Password must be at least 8 characters", "Password must contain at least one uppercase letter", "Password must contain at least one number". The text typed stays |
| Submitting | "Confirming..." until home opens. Field and checkbox disabled |
| Confirmed and signed in | Home opens and replaces this page in the history |
| Confirmed, sign-in failed | Sign out any other account on this browser, then `/login?verified=true` (section 5) |
| Server unreachable on submit | `UNREACHABLE` above the form |
| Other failure on submit | "Something went wrong. Please try again." above the form |
| Check failed on load | h1 "We couldn't check your link". `UNREACHABLE`, or "Something went wrong. Please try again." Button **Try again** (`PRIMARY_BUTTON`) repeats the check without a reload |
| Account being deleted | h1 "This account is being deleted". "You can't use this address yet. Try again later." Link "Go to the home page" |

### Link not usable, and no link
One screen with two texts. The same screen appears when the link stops working between opening and submitting.
```
{h1, focused}
{body}
Email address  [______________________]
[ Send a new link ]
[message]
Sign in                Reset your password
```
| Case | h1 | Body |
|---|---|---|
| Expired, used, replaced or unknown, or the address already has a confirmed account with exactly that spelling | "This link is no longer valid" | "It may have expired, been used, or been replaced by a newer one. If you've already chosen a password, sign in." |
| No token, such as after a reload | "Open the link from your email again" | "This page only works when it's opened from the link in your email. If you can't find it, ask for a new one." |

- **Send a new link** is `PRIMARY_BUTTON` in the first case and `OUTLINE_BUTTON` in the second. Busy: "Sending...". The address is filled in when the page knows it.
- Replies are the existing resend texts, shown under the button inside a `role="status"` region: "Request received. We send a new link only if this address is waiting to be confirmed. If nothing arrives in a few minutes, check spam or try again later.", "Too many requests. Please try again later." Focus returns to the button. "Please enter a valid email address" is a field error.
- A submit that got no reply may have gone through. Trying again then shows the first case, whose body points to sign-in.

## 5. Login
Sign-in checks only that both fields are filled in: "Email is required", "Password is required". There is no format or length rule. The form is otherwise unchanged except for a hint under the email field, sign-in mode only, shown to everyone and linked to the field: **"Type your address exactly as you signed up"**.

| Case | Message | Focus and actions |
|---|---|---|
| Wrong password, unknown address, no password on the account | "Invalid email or password" | Alert; focus the password field and select its text |
| Attempt limit | "Too many sign-in attempts. Wait 15 minutes, reset your password, or continue with Google." "reset your password" links to `/forgot-password` | Focus the message. Address and password stay. **Sign in**, **Forgot password?** and **Sign in with Google** stay enabled; the message has no second Google button and no countdown |
| Waiting for confirmation | "Please confirm your email first. Open the link we emailed you and choose your password there." | Focus the message. Button "Send a new link" / "Sending..." in the box, as today's resend button. The reply is the existing resend text; focus the reply |
| Account being deleted | Existing text | Alert |

**Messages from the address.** Also shown when the address was opened from a bookmark:

| Parameter | Text |
|---|---|
| `verified=true` | "Your account is ready. Sign in with your password." (`role="status"`) |
| `error=missing-token`, `invalid-token`, `token-expired`, `account-deleting`, `verification-failed` | Existing texts. `token-expired` keeps its resend button, labelled "Send a new link" |

## 6. Forgot password
h1 "Forgot Password". Intro: "Enter your email address to ask for a reset link". Under the field: "Type your address exactly as you signed up". Button "Request Reset Link", busy "Please wait...".

| Case | Text |
|---|---|
| Any valid address | "Request received. If this address has an account, we'll email a reset link. If nothing arrives in a few minutes, check spam or try again later." (`role="status"`). Nothing is added under it. The address stays in the field so its spelling can be checked |
| Limited | "Too many requests. Please try again later." |
| Empty or invalid | "Email is required" / "Please enter a valid email address", under the field |
| Other failure | "Something went wrong. Please try again." |

After a reply without a field error, focus returns to the button.

## 7. Reset password
The token is handled as in section 4 and checked when the page opens, so nobody types a password for a link that cannot work. The check changes nothing. Loading and "Check failed on load" are as in section 4.

**Ready**: h1 "Choose a new password". Fields "New Password", with the hint "Must be at least 6 characters", and "Confirm New Password", both `autoComplete="new-password"`. Button "Save password", busy "Saving...". Link "Back to Login". No token field and no address.

| State | Shows |
|---|---|
| Rule error | "Password must be at least 6 characters long", under the first field |
| Mismatch | "Passwords do not match", under the second field; both keep their text |
| Expired, used or unknown | h1 "This link is no longer valid". "It may have expired or been used. If you've already saved a new password, sign in." |
| No token, such as after a reload | h1 "Open the link from your email again". "This page only works when it's opened from the link in your email. If you can't find it, ask for a new one." |
| Success | h1 "Your password is saved". "You can sign in with it now." Link styled as `PRIMARY_BUTTON`: "Sign in". The page does not move on by itself |
| Unreachable or other failure on submit | As in section 4 |

Both link screens have "Request a new link" (`/forgot-password`, styled as `PRIMARY_BUTTON`) and "Sign in".

## 8. Profile: change password
Same form and message box (including its mono style). The box sits above the card, so after a submit it takes focus and scrolls into view. The form stays open and filled in after an error, and nothing is saved.

| Case | Text |
|---|---|
| Limited | "Too many attempts. Wait 15 minutes or reset your password. Nothing was changed." |
| No password on the account | "This account has no password yet. To add one, ask for a reset link." |
| Unreachable | `UNREACHABLE`; the button works again |

"reset your password" and "ask for a reset link" link to `/forgot-password`, underlined, in the box's text colour. Other texts are unchanged.

## 9. Emails
Both use the account-exists layout and colours (solid `#764ba2` button, small text `#666`), with every link also shown as text.

**Confirmation.** Subject "Confirm your email - Denotes". Heading "Confirm your email".
> Hi {name},
>
> Welcome to **Denotes**! Confirm your email address and choose a password to finish your account.
>
> [Confirm and choose a password]
>
> Or copy and paste this link into your browser: {link}
>
> **This link will expire in 24 hours.** If you asked for more than one, only the newest works.
>
> If you didn't sign up for Denotes, you can ignore this email.

**You already have an account.** Unchanged, plus one paragraph after "Forgot your password?":
> When you sign in or reset your password, type your address exactly as you signed up, including any capital letters.

The password reset email is unchanged.

## 10. Check in a browser
At 390 px and desktop, light and dark, with the keyboard only: every state above, a 60-character address, a reload on both token pages, a password manager saving the address with the new password, and the login limit message with its link and the Google button.
