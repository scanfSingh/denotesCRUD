# Tasks: privacy-and-deletion

Four parts, one commit each, in this order; later parts change some of the same files. Within a part, backend and frontend tasks share no files and can run at the same time once the contracts named under "Depends on" exist. Exact files per part: design.md, "Impacted files". Each task starts with its failing test (test.md). Numbers in brackets are acceptance criteria.

## Implementation Checklist

### Part 1: account deletion

**backend-engineer**
- [x] 1.1 Contracts and flag: `lib/account/types.ts`, `app/account-actions.ts` with the three signatures (answering "off"), both flag files for `account.selfDeletion`. Depends on nothing (1)
- [x] 1.2 Extend `lib/invites/__testutils__/fakeDb.ts` as described in test.md; existing suites stay green. Depends on nothing
- [x] 1.3 `lib/account/marker.ts`, and the session check in the `jwt` callback of `lib/auth.ts`. Depends on 1.2 (13)
- [x] 1.4 `lib/account/dataMap.ts` with the guard test. Depends on 1.2 (9, 10, 11)
- [x] 1.5 `lib/admin/adminCount.ts`, used by `setUserAdmin`. Depends on 1.3 (7)
- [x] 1.6 `lib/account/deletion.ts` and the hook in the practice-reminders route. Depends on 1.3 to 1.5 (8, 9, 10, 15, 16, 17)
- [x] 1.7 Entry points without a session: `lib/auth.ts` (both sign-ins), `app/actions.ts` (sign-up, resend, reset), verify-email route, the sign-up notice in `lib/email.ts`. Depends on 1.6 (14, 15, 17)
- [x] 1.8 What others can reach: `app/actions.ts`, `app/invite-actions.ts`, `lib/friends/requests.ts`, `lib/invites/landing.ts`, `lib/reportCard/store.ts`, `lib/announcements/store.ts`, `lib/dailyPractice/store.ts`, and `mayNotify` in `lib/email.ts`. Depends on 1.3 (11, 12)
- [x] 1.9 `lib/account/confirm.ts`, the code email in `lib/email.ts`, and the three actions. Depends on 1.6 (1 to 8, 16)
- [x] 1.10 Documents: `FEATURE_FLAGS.md`; `QUICK_START.md` section "Account deletion" with the owner's steps (below); `PRODUCTION_CHECKLIST.md`. Depends on 1.9 (18)

**frontend-engineer** (depends on 1.1; mocks the actions in tests)
- [x] 1.11 `app/profile/DeleteAccountSection.tsx` and its place in `app/profile/page.tsx`, with no redirect while a request is out (1 to 8)
- [x] 1.12 `app/account-deleted/page.tsx` (8, 16)
- [x] 1.13 `app/login/page.tsx`: the message for the code `account_deleting` and for `?error=account-deleting` (14)

Owner's steps for 1.10, with a test account only: turn the flag on; create a second account and a friend; add a topic, note, task for the friend, share, CV and public card; open the account in a second browser; download the data; delete; check the result page, the second browser, the card link, the friend's pages; sign up again with the same address and find an empty account. Also: `CRON_SECRET` is needed for automatic retry and the late sweep; clear the search index before removing its settings; the flag can be turned off at any time.

### Part 2: privacy page
Depends on part 1.

**backend-engineer**
- [ ] 2.1 `lib/privacy/settings.ts` and the flag `privacy.page`. Depends on nothing in this part (19 to 22)
- [ ] 2.2 `app/admin-privacy-actions.ts`. Depends on 2.1 (20, 21)
- [ ] 2.3 `lib/privacy/cvRemoval.ts` and `app/sitemap.ts`. Depends on 2.1 (19, 22, 26)
- [ ] 2.4 Documents: the flag, the three settings and how to publish (21)

**frontend-engineer** (depends on 2.1 to 2.3 for the types)
- [ ] 2.5 `PrivacyLink.tsx`, `app/providers.tsx`, `app/layout.tsx` (19, 23)
- [ ] 2.6 `app/privacy/page.tsx`, from "Privacy page facts" in design.md. Depends on 2.5 (19, 21, 22, 24 to 27)
- [ ] 2.7 `/admin/privacy`: page, `PrivacyClient.tsx`, sidebar item (20, 21)
- [ ] 2.8 The links in every place listed in `ux.md` section 5, and on `/account-deleted`. Depends on 2.5 (23)

### Part 3: existing public text (frontend-engineer)
Depends on part 2.
- [ ] 3.1 The mock interview FAQ and its structured data (28)
- [ ] 3.2 The guest home FAQ and the sentence in "Your data" (29)
- [ ] 3.3 Read every row of "Public text corrections" and the final text of `/privacy` against the code once more (25, 27, 29)

### Part 4: interview role and skills
Depends on part 3.
- [ ] 4.1 backend-engineer: constants, texts and the check in `app/api/interview/start/route.ts` (30, 31, 33)
- [ ] 4.2 frontend-engineer: the form in `MockInterviewApp.tsx`. Depends on 4.1 (30 to 33)
- [ ] 4.3 backend-engineer: `MOCK_INTERVIEW_SETUP.md`

### Final check (backend-engineer)
Depends on parts 1 to 4.
- [ ] 5.1 `npx tsc --noEmit`, the full Jest suite in two shards, `npm run build`
- [ ] 5.2 The browser check in test.md; record what was run and what is open

## Notes
- No new dependency, cron, required environment variable or migration. Nothing is deleted automatically except by a confirmed deletion.
- Each part passes `tsc` and its own tests before its commit, and its texts are true without the later parts.
- Every function that needs the time takes `now`. No test waits or asserts elapsed time.
- Log ids, step numbers and counts only.
- Do not invent an operator name, contact address or retention period, also not in tests, documents or placeholders. Tests use obvious stand-ins such as "Operator A" and `contact@example.com`.
