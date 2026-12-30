# Proposal: privacy-and-deletion

## Problem Statement
People who store notes, a CV and interview answers in denotes cannot delete their account, and there is no page that tells them what is stored and which outside services receive it. The owner has no privacy page ready to publish, and some public text does not say that past interviews keep a copy of the CV text.

## Goals
- A user can delete their own account and data from Profile, without harming anyone else's.
- The owner can publish an accurate privacy page by filling in three settings.
- Public text matches what is stored.

## Non-Goals
- Claiming legal compliance, or writing terms of service.
- Deleting old CVs or other data automatically.
- Admins deleting other people's accounts; deactivation; undo or a grace period.
- Changing what "Download my data" contains.
- Cleaning provider backups, provider logs or emails already delivered.
- Length limits for anything other than the interview role and skills.
- A migration, required environment variable, new cron, dependency or paid service.

## User Stories
- **Must** A. As a user, I can delete my account and my data, so denotes no longer holds them. (1-18)
- **Must** B. As someone who shares with that user, my own things stay and keep working. (10, 11)
- **Must** C. As a visitor or user, I can read what is stored and where it goes, before I sign up or upload a CV. (19-27)
- **Must** D. As the owner, I publish the page only when I have said who I am, how to reach me and how long CVs are kept. (19-22)
- **Must** E. As a user, what I read about my CV is true. (28-29)
- **Must** F. As a user, I am told when my interview role or skills are too long. (30-33)

## Acceptance Criteria
"Deletion flag" and "privacy flag" are two new flags, both off by default and switchable at /admin/flags. "Deleting" is the state from a confirmed request until the account is gone.

### Part 1: account deletion (Must)
- [ ] **1** With the deletion flag off, Profile shows no deletion section, and a direct request to delete or to send a code is refused by the server and changes nothing.
- [ ] **2** With the flag on, Profile says before anything is confirmed: what is deleted; that topics you shared disappear for the people you shared with; that tasks you created are permanently deleted, including those assigned to others, with the number of those; that tasks others assigned to you stay with them, unassigned; that the public report card stops working; that a few records without name, address or content are kept; what is not removed at once (provider backups and logs, emails already sent); and that deletion cannot be undone. It offers "Download all my data" there. A failed or rate-limited download does not block deletion.
- [ ] **3** Deletion needs the typed word DELETE and proof of identity. A missing or wrong word changes nothing and says what to type.
- [ ] **4** An account with a password, also one that signs in with Google, must enter it. A wrong password changes nothing and says so. Repeated wrong attempts are rate limited.
- [ ] **5** An account without a password asks for a one-time code, sent only to the account's own address. A wrong, expired or used code, or too many wrong tries, changes nothing and says to request a new one. Sending is rate limited. The code is not stored in readable form.
- [ ] **6** If the code email cannot be sent (also when email is not set up), the page says so, does not claim a code was sent, and nothing changes.
- [ ] **7** The last admin is refused, with a message to make someone else an admin first; nothing changes. Admins are admin accounts and verified ADMIN_EMAIL accounts, not counting any that are deleting.
- [ ] **8** After success the user is signed out and sees that the account was deleted. A second or repeated request causes no error and no further change.
- [ ] **9** After completion, no record in the database or notes search index holds the user's name, address or written content as stored by the app about them, and records kept in anonymised form are listed in design.md. Text that other people typed themselves may still mention the person. Every place the code stores user data is listed in design.md as delete, anonymise or keep, with a reason.
- [ ] **10** Other users' records are unchanged, byte for byte, except: removal of the deleted user's id, name or address from friend, request, share and invite records; unassigning the deleted user from tasks others created; and removal of links to deleted items. design.md names the collection and field for each; no other change is allowed. This is tested with at least two users with shared and overlapping data.
- [ ] **11** Other users' pages still load without errors: the deleted user is gone from friends, requests and share lists; topics the user shared are no longer shown; tasks the user created are deleted, also when assigned to someone else; tasks others assigned to the user stay with their creator, unassigned. Nothing others can see shows the user's name or address.
- [ ] **12** From the start of deletion, the public report card (page, preview image and print page) and the user's invite links and shares no longer work. From the start of deletion, no reminder, announcement, share, invite or other notification email is sent to the account except the deletion flow's own, and no scheduled job creates new records for it.
- [ ] **13** From the start of deletion, every other signed-in device is treated as signed out on its next request and can read or write nothing. This holds whatever the deletion flag says. If the check itself cannot be made because the database is unavailable, the request proceeds as signed in; this is the one exception, and the later sweeps cover it.
- [ ] **14** While deleting, sign-in (password or Google), sign-up, verification and password reset for that address never revive or recreate the account; password sign-in shows a message that deletion is still in progress only after a correct password, and Google sign-in only after signing in with Google. Sign-up shows the same screen as any other sign-up, and the address is emailed a notice that deletion is still in progress, within the usual mail limits.
- [ ] **15** A deletion stopped part-way is finished by the existing daily scheduled job, also if the deletion flag has since been turned off. Running any step again is harmless. The deletion record is kept until one further sweep, run by the daily job no sooner than 15 minutes after the account record is removed, has removed anything written late, including in the search index. Without the scheduled job, an unfinished deletion is also resumed when someone successfully signs in or tries to sign up with that address; the attempt is answered as in 14 and creates nothing.
- [ ] **16** If an outside store cannot be cleaned, the user is told that the account is closed and that this part is still pending, never that everything was removed. It is retried by the daily job until it succeeds, and the user is told so only when that job is configured (CRON_SECRET); it does not keep the address blocked once the account record is gone.
- [ ] **17** After the account record is gone, the same address can sign up again (password or Google) and gets an empty account with none of the old data, role or report card address content.
- [ ] **18** The setup docs give the owner a short step-by-step test with a test account, including the second-device check, and say that CRON_SECRET is needed for automatic retry and the late sweep. No log written by deletion contains an address or user content.

### Part 2: privacy page (Must)
- [ ] **19** With the privacy flag off, /privacy returns 404, nothing links to it, and it is not in the sitemap.
- [ ] **20** Admins have one form for operator name, contact address and CV retention period. All are empty by default. Non-admins can neither open nor save it. An empty or whitespace-only value counts as missing; an invalid contact email or over-long value is refused with a message and the old value stays.
- [ ] **21** With the flag on and any of the three missing, the page behaves as in 19, and the admin form says which are missing. If the settings cannot be read, /privacy shows no partial page and nothing else on the site breaks.
- [ ] **22** With the flag on and all three set, the page shows them exactly as entered, as plain text, and is in the sitemap. It says that denotes does not delete CVs automatically, so the entered period is not presented as automatic.
- [ ] **23** Then it is linked from the public page footers, the signed-in home, sign-up and every place a CV is uploaded. Following a link from a form does not require signing in.
- [ ] **24** In plain language it says which data is stored and why, including the last sign-in date, usage records, and the copy of CV text kept with past interviews; and what administrators can see about an account.
- [ ] **25** It says which outside services receive what: AI, speech (including the browser's own dictation and any voice model download), email, hosting and its analytics, database, search index and sign-in. It covers cookies and browser storage. Every statement matches the code; design.md records the source of each.
- [ ] **26** It says how to download data, remove a CV (including the copies in past interviews) and delete the account. Self-service deletion is described only while the deletion flag is on; a feature that is off is not offered as a way to do these things. It says that a few records without name, address or content are kept after deletion.
- [ ] **27** It makes no claim of legal compliance and no promise the code does not keep.

### Part 3: existing public text (Must)
- [ ] **28** The mock interview FAQ answer "What happens to my resume?", and its structured data, say that past interviews keep a copy of the CV text. They name a way to remove it only when that way is available with the current flags; otherwise they state only that the copy is kept.
- [ ] **29** Every other public or in-app statement about what is stored or deleted is checked against the inventory; each contradiction is corrected and listed in design.md. This applies with both new flags off.

### Part 4: interview role and skills (Must)
- [ ] **30** A role of up to 100 characters and a skills entry of up to 600 characters are accepted, counted after trimming. One character more is refused.
- [ ] **31** The page shows the limit message under the field, keeps everything entered and sends no request. The server refuses with status 400 and the same message: no interview is created, no CV saved, no daily limit used, no AI call made.
- [ ] **32** Existing interviews with a longer role or skills still open, continue, finish and show their reports unchanged. A longer role from an earlier interview is not pre-filled.
- [ ] **33** Starting from a job-match link, or with skills left blank so CV topics are used, is never refused for length. Any button that reuses an earlier stored role or skills is never refused either: the value is shortened to the limit if needed, without an error.

## Decisions
- Proof is the password where there is one, otherwise an emailed code; both also type DELETE.
- Personal content the user created is deleted even where others could see it. Content published for the whole site by an admin (announcements, site settings, flags, privacy settings, public knowledge base) is kept, with any reference to the admin's id, name or address removed. Content others created stays theirs.
- An account being deleted cannot be brought back.
- The privacy page has its own flag and also needs all three settings.
- The existing download is offered as it is; it is not required before deletion.

## Assumptions
- Code: valid 15 minutes, 5 tries, at most 3 sends an hour.
- Limits: 100 characters for the role and 600 for skills, which fits everything a job-match link can fill in.
- The CV retention period is free text in the owner's words, up to 200 characters; the name up to 100.
- Removing invitations other people addressed to the deleted user's address is acceptable, so the address is not kept.
- Resuming by the daily job can take up to a day. Automatic retry and the late sweep need the scheduled jobs to be configured (CRON_SECRET); without them, only a sign-in or sign-up attempt resumes an unfinished deletion.

## Owner decisions still open
- Operator name (who runs denotes). The page stays unpublished until entered.
- Public contact address. Same.
- How long CVs are kept. Same. Automatic deletion, if wanted, is a later change.
- When to turn on the two flags, after running the test in the setup docs.
- Whether the published text meets the owner's legal obligations; this change does not assess that.
