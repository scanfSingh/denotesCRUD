# UX: privacy-and-deletion

Extends the existing Profile cards, admin console, sign-in page, footers and mock interview form. No new tokens or dependency. Where this differs from `proposal.md`, the proposal wins. `{…}` is filled in at run time.

## 1. Profile: "Delete account"
Last card on `/profile`, after the reminder toggle, before the version pill. Absent when the deletion flag is off. Card classes as `DownloadDataSection`, border `border-red-700 dark:border-red-400 mono:border-black`. All inline: no dialog (the typed word and proof are the confirmation; `ConfirmDialog` is not used).

```
[Delete account]                              h2
Permanently delete your account and data.
[ Delete my account ]                         outline, aria-expanded=false

opened (same at 360 px; buttons full width, stacked below sm)
[Delete account]
Before you delete                             h3, focused on open
  What is deleted / kept (list)
[ Download all my data (.zip) ]
Password or code block
Type DELETE to confirm  [__________]
[error]
[ Keep my account ]  [ Delete my account permanently ]
```

"Keep my account" clears every field, closes, and focuses the collapsed button.

### Opened text
While reading: "Checking your account…" (`role="status"`). Failed, including the task count: "We couldn't check your account, so deletion can't start yet. Nothing was changed." and **Try again**. No confirm form until it succeeds.

Intro: "This cannot be undone."

**Deleted**
- "Your profile, topics, notes, subjects, CV, interviews, results and other things you created."
- "Topics you shared. They disappear for the people you shared them with."
- "Tasks you created, including tasks assigned to other people: {n}." (n = 1 or more, or 0; always this form)
- "Your public report card and invite links stop working at once."

**Stays**
- "Tasks other people assigned to you stay with them, unassigned."
- "Text other people typed themselves may still mention you."
- "A few records without your name, address or content."

**Not removed at once**
- "Copies in our providers' backups and logs, and emails already sent."

The engineer adjusts the first bullet only if design.md's inventory requires it.

Under the list: "Want a copy first?" with `DownloadButton url="/api/export/all"` "Download all my data (.zip)". Its own errors and rate limit show as today and never disable deletion.

### Last admin
Replaces download, proof and confirm: "You're the only admin. Make someone else an admin first, then come back here." Buttons: link **Manage users** (`/admin/users`), **Keep my account**. If found only on submit, the same text appears as the form error.

### Proof: password (any account that has one, also with Google)
Choose by whether a password is stored, not by the "Sign-in Method" row.
Label "Your password" (`type="password"`, `autoComplete="current-password"`). Below: link "Forgot your password?" to `/forgot-password`.

### Proof: emailed code (no password)
| State | Shows |
|---|---|
| Not sent | "To check it's you, we'll email a code to {email}." **Email me a code** |
| Sending | Button disabled: "Sending…" |
| Sent | "We sent a code to {email}. It works for 15 minutes." Field "Code from the email" (`inputMode="numeric"`, `autoComplete="one-time-code"`), focused. Link-style button **Send a new code** |
| Resent | "We sent a new code to {email}. Only the newest code works." |
| Send failed | "We couldn't send the code, so nothing was changed. Try again in a few minutes." |
| Email not set up | "denotes can't send email right now, so we can't check it's you. Nothing was changed. Contact the person who runs this site." |
| Send limit | "You've asked for too many codes. Use the last one we sent, or try again in an hour." |

The field appears only after a confirmed send (or the limit message after an earlier send). If code entry is digits only, do not say so in text; if design.md picks letters, drop `inputMode`.

Confirm field: label "Type DELETE to confirm", `autoComplete="off" autoCapitalize="characters" spellCheck={false}`. Exact match after trimming, capitals.

### Errors on submit (nothing changes in any of these)
The confirm button stays enabled; check word and empty fields on press. Show all field errors, focus the first.

| Case | Text | Where / focus |
|---|---|---|
| Word missing or wrong | "Type DELETE in capital letters." | Under word field |
| Password empty | "Enter your password." | Under password |
| Password wrong | "That password isn't right. Try again." | Under password; select it |
| No code sent yet | "Ask for a code first, then enter it here." | Form error; focus **Email me a code** |
| Code empty | "Enter the code from the email." | Under code |
| Code wrong | "That code isn't right. Check the email, or send a new code." | Under code |
| Code expired or used | "That code no longer works. Send a new code." | Under code |
| Code tries used up | "Too many wrong tries. Send a new code." | Under code |
| Password rate limit | "Too many tries. Wait a while, then try again." | Form error |
| Flag turned off meanwhile (send or delete) | "Account deletion isn't available right now. Nothing was changed." | Form error; disable send and delete |
| Failed before start | "Deletion didn't start and nothing was changed. Try again." | Form error |

### In progress
Fields and buttons disabled; confirm reads "Deleting…". Below, `role="status"`, focused: "Deleting your account. Keep this page open." and "This can take a minute. If you close it, you can't use the account again, and any unfinished part is done later." Add a `beforeunload` prompt. No progress bar or cancel.

While the request is out, the Profile page must not redirect to `/login` if the session ends.

No reply (network lost): "We lost the connection, so we don't know if deletion started. Reload this page. If you're asked to sign in, deletion has started." **Reload** button.

## 2. `/account-deleted` (new public page)
After any accepted request: `signOut({ redirect: false })`, then `location.replace("/account-deleted?state=…")`. Public, not gated by either flag, `noindex`. Unknown or no state: redirect to `/`. Layout as the invite page card (centred, `max-w-md`); h1 focused on load. A repeated request lands here too.

| state | h1 | Body |
|---|---|---|
| `done` | "Your account was deleted" | "Copies in our providers' backups and logs, and emails already sent, are not removed at once." "You can sign up again with the same address. You'll start with an empty account." |
| `pending` (outside store failed) | "Your account is closed" | "Your account can't be used any more. One part isn't deleted yet: copies held by an outside service." |
| `unfinished` (stopped half-way) | "Your account is closed" | "Deletion isn't finished yet. Your account can't be used, and your report card and shared links no longer work." |

`pending` and `unfinished` add "We'll try again automatically, usually within a day." only when scheduled jobs are configured. When they are not: `pending` adds "Contact the person who runs this site to finish it."; `unfinished` adds "To finish it, try signing in with your old details." Never say "everything was deleted". Link: "Go to the home page". If the privacy page is published, also "Privacy".

## 3. Other devices, sign-in and sign-up
- A second device is treated as signed out on its next request: the existing redirect to `/login`, with no special message (the session no longer says why). A save attempted there fails with the existing signed-out error.
- One message, in the login page's `MessageBox tone="error" role="alert"`: "This account is still being deleted. You can't sign in with this address yet. Try again later."

| Attempt | Behaviour |
|---|---|
| Password sign-in, correct password | The message. Wrong password: existing "Invalid email or password" |
| Google sign-in | Back to `/login?error=account-deleting`, which shows the message (never NextAuth's default error page) |
| Sign-up | The same inbox screen as any other sign-up. The address gets an email: "This account is still being deleted. You can't sign up with this address yet. Try again later." |
| Verification link | Same redirect as Google |
| Forgot password | Existing neutral reply; nothing sent |

## 4. Privacy page `/privacy`
Follows light, dark and mono. Readable signed out; no `Navigation`.
```
[denotes logo -> /]
Privacy                         h1
intro
On this page: links to each h2
h2 sections (h3 for services)
footer: Home · Sign in
```
`max-w-2xl mx-auto px-4 py-10`, single column at all widths, `text-base leading-relaxed`, `break-words`. Lists, no tables (360 px). Text `text-gray-800 dark:text-gray-200 mono:text-black` on `bg-white dark:bg-gray-900 mono:bg-white`; links underlined, `text-indigo-700 dark:text-indigo-300 mono:text-black`. Owner values are plain text (never auto-linked or HTML), `whitespace-pre-wrap`.

Tone: "you" and "denotes", short sentences, present tense, facts only. No "we take privacy seriously", "secure", "compliant", "never shared".

Intro: "This page says what denotes stores, where it goes and how to remove it."

Order and headings:
1. **Who runs denotes**: "denotes is run by {operator}." "Questions about your data: {contact}."
2. **What is stored and why** (from the inventory: account and last sign-in date; what you write; friends and sharing; CV and interviews; results and report card; reminders and notifications; usage and security records)
3. **Services that receive your data**, h3: **AI**, **Speech** (includes browser dictation and the voice model download), **Email**, **Hosting and analytics**, **Database and search**, **Sign-in**
4. **Cookies and browser storage**
5. **What admins can see**
6. **Your CV**
7. **How long CVs are kept**
8. **Download your data**
9. **Remove your CV or delete your account**

Sections 2 to 5 are written by the engineer from design.md's inventory: name each service, what it gets and why, one bullet each.

Draft text:
- **Your CV**: "denotes stores the text taken from your CV, not the file. Each mock interview also keeps a copy of that text. The text is sent to AI services to write questions and feedback." (verify the uses)
- **How long CVs are kept**: "CV retention period, as stated by {operator}:" then `{retention}` on its own line, then "denotes does not delete CVs automatically. Your CV and its copies stay until they are removed."
- **Download your data**: "Sign in, open Profile and choose Download all my data (.zip). It holds what you have written and your results, not every record listed on this page."
- **Remove your CV** (only while CV removal in Profile is on): "In Profile, choose Delete CV. Tick Also remove my CV text from past mock interviews to clear those copies too. Scores, answers and feedback stay." When off: "To ask for your CV to be removed, write to {contact}."
- **Delete your account**, deletion on: "In Profile, under Delete account, choose Delete my account. Your content is deleted, including tasks you assigned to others. It cannot be undone. A few records without your name, address or content are kept. Copies in providers' backups and logs, and emails already sent, are not removed at once."
- Deletion off: "To ask about deleting your account, write to {contact}."

## 5. Links to the privacy page
Shown only when published (flag on and all three values). Otherwise nothing renders, including separators. Client components need that one boolean from the server.

| Place | Text | Placement and style |
|---|---|---|
| Guest home footer, mock interview landing footer | "Privacy" | Last item in `nav[aria-label="Footer"]`, same link classes; wraps at 360 px |
| Signed-in home footer | "Privacy" | After Friends, same classes; that row gets `flex-wrap justify-center` |
| Sign-up mode only | "How denotes handles your data" | Centred `text-sm` under the Google button; `text-blue-700 dark:text-blue-300 underline` |
| Profile "Career / CV", under the upload controls | same | `text-sm underline`, card link colours |
| Mock interview, under the resume block (also when a saved CV shows) | same | `mt-1.5 text-xs text-purple-300 underline` |
| Home CV card, every state with Upload or Replace CV | same | Last line, existing `linkCls` |

Links in forms open in a new tab so nothing typed or chosen is lost: `target="_blank"`, plus `<span className="sr-only"> (opens in a new tab)</span>`. They sit after the control, not inside its `<label>`.

## 6. Admin: `/admin/privacy`
New sidebar item "Privacy page" after "Announcements". h1 (`tabIndex={-1}`), status box, three fields, **Save**. Use `INPUT`, `BTN_PRIMARY`, solid admin colours, `max-w-2xl`.

Intro: "These three details appear on the public privacy page. All are needed before it can be published." Under Save: "Clearing a field and saving takes the page down."

| Field | Hint | Limit |
|---|---|---|
| "Who runs denotes" | "A person or organisation name." | 100 |
| "Contact email" | "Shown publicly." | a valid email |
| "How long CVs are kept" (textarea, 3 rows) | "In your own words. denotes does not delete CVs automatically." | 200 |

No placeholders (nothing to copy by accident), no `maxLength`.

| State | Status box (words first; colour second) |
|---|---|
| Empty or partly filled | "Not published. Still missing: {field labels}." Flag link below |
| Complete, flag off | "Not published. Turn on Privacy page in Feature flags to publish it." |
| Live | "Published." link "View the privacy page" |
| Load failed | Alert: "Couldn't load the privacy settings. Reload the page." No form, so blanks can't overwrite |
| Saving | Button "Saving…", disabled |
| Saved | `role="status"`: "Saved." and the status box updates |
| Invalid | Under the field: "Enter a valid email address, for example name@example.com." / "Use 100 characters or fewer." / "Use 200 characters or fewer." Nothing is saved, stored values stay, typed text stays, first bad field focused |
| Save failed | Alert: "Couldn't save. Nothing was changed. Try again." |

Partial saves are allowed; whitespace only is empty. Flag labels: "Account deletion" and "Privacy page".

## 7. Mock interview FAQ (page and structured data, same string)
Question unchanged. Answer: "We store the text extracted from it and the file name, not the file. Each mock interview also keeps a copy of that text. The text is sent to an AI service to write your interview questions and feedback."
Append the first that applies:
- CV removal in Profile on: " To remove it while a CV is saved, open Profile, choose Delete CV and tick Also remove my CV text from past mock interviews."
- else deletion on: " To remove it, delete your account in Profile."
- else privacy page published: " The privacy page says who to ask to remove it."
- else nothing.

## 8. Role and skills limits
Under the field, in the slot used by the hint; the error replaces the hint. Checked on **Start** only, together with the CV and missing-role checks; typing in that field clears its error. Everything entered and the chosen file stay.
- Role: "Use 100 characters or fewer for the target role."
- Skills: "Use 600 characters or fewer for skills."

Count after trimming. No `maxLength` (it would cut pasted text silently) and no counter. Classes and ARIA as the existing role error: `border-red-400`, `<p id="skills-error" role="alert" className="mt-1.5 text-xs text-red-400">`, `aria-invalid`, `aria-describedby`. Focus the first invalid field: CV, role, skills. A server refusal shows under the same field, not above the button. Values from job-match links, CV topics and reuse buttons never show these.

## 9. Accessibility and checks
- Keyboard order follows the reading order; Enter in a deletion field submits; Enter in the code field never sends a new code. Escape does nothing (not a dialog).
- Every input has a visible label; errors are linked with `aria-describedby` and `aria-invalid`, and start with the fix, so red is never the only sign. Field and form errors `role="alert"`; progress and "sent" messages `role="status"`, in a region that exists before its text changes.
- Focus: as stated per state; after a form error, the error (`tabIndex={-1}`) unless a field is named.
- Targets at least 44 px. At 360 px nothing scrolls sideways; long email addresses use `break-all`.
- Delete button: `bg-red-700 text-white mono:bg-black`. Errors `text-red-700 dark:text-red-300 mono:text-black` (about 6.5:1 on white, 8:1 on gray-800); body `text-gray-700 dark:text-gray-300` (above 9:1). No `slate-500` or `gray-400` on light backgrounds for new text.
- Browser check at 360 and 1280 px, light, dark and mono, keyboard and screen reader: every row above, two devices, a 100-character operator name without spaces, a zero and a large task count.
