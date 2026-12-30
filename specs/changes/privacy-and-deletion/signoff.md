# Signoff: privacy-and-deletion

Generated: 2026-12-30T11:47:34Z
Branch: feature/privacy-and-deletion (code HEAD aec529c, base fb08e75)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All ticked, with code in the diff |
| 2 Spec conformance | ✅ | Independent review of the diff; its spec corrections are applied |
| 3 Acceptance criteria | ✅ | 1 to 33, confirmed separately by both product owners |
| 4 Safety and hygiene | ✅ | Deletion is scoped to the signed-in id; security review without blockers. No new dependency, required environment variable or migration |
| 5 Jest | ✅ | 441 suites, 5827 tests passed, run by the lead as two shards |
| 6 tsc and build | ✅ | Both exit 0, run by the lead |

## Acceptance Criteria
Test names are the short names in test.md. "Browser" is Chrome on the production build with an in-memory MongoDB stand-in and faked AI and mail.

- [x] 1: `app/account-actions.ts`; `acts`, `card`
- [x] 2: `app/profile/DeleteAccountSection.tsx`; `card`, `confirm`, browser
- [x] 3: `lib/account/confirm.ts`; `confirm`, `card`, browser
- [x] 4: `lib/account/confirm.ts` checkPassword; `confirm`, `card`, browser
- [x] 5: `lib/account/confirm.ts` checkCode; `confirm`, `card`, browser
- [x] 6: `lib/account/confirm.ts` sendDeletionCode; `confirm`, `card`
- [x] 7: `lib/admin/adminCount.ts`; `confirm`, `run`, browser
- [x] 8: `app/account-deleted/page.tsx`; `result`, `confirm`, browser
- [x] 9: `lib/account/dataMap.ts`; `data`, `guard`, browser
- [x] 10: `lib/account/dataMap.ts`; `data`, browser
- [x] 11: `app/actions.ts`; `others`, browser
- [x] 12: `lib/reportCard/store.ts`, `lib/invites/landing.ts`, `lib/email.ts`; `others`, `mail`, browser
- [x] 13: `lib/auth.ts` jwt, `lib/account/marker.ts`; `auth.deleting`, `marker`, browser
- [x] 14: `lib/auth.ts`, `app/actions.ts`, verify-email route; `signin`, `entry`, `verify`, browser (password and sign-up)
- [x] 15: `lib/account/deletion.ts`, practice-reminders route; `run`, `cron`, browser
- [x] 16: `lib/account/deletion.ts`, `app/account-deleted/page.tsx`; `run`, `result`, browser
- [x] 17: `lib/account/deletion.ts`; `run`, `signin`, browser
- [x] 18: `QUICK_START.md`; `docs`, browser (server log)
- [x] 19: `app/privacy/page.tsx`, `lib/privacy/settings.ts`; `page`, `links`, `sitemap`, browser
- [x] 20: `app/admin-privacy-actions.ts`; `settings`, `admin`, `form`, browser
- [x] 21: `lib/privacy/settings.ts`; `settings`, `form`, browser
- [x] 22: `app/privacy/page.tsx`, `app/sitemap.ts`; `page`, `sitemap`, browser
- [x] 23: `app/components/PrivacyLink.tsx`; `links`, browser
- [x] 24: `app/privacy/page.tsx`; `page`, review
- [x] 25: `app/privacy/page.tsx`; `page`, review
- [x] 26: `app/privacy/page.tsx`, `lib/privacy/cvRemoval.ts`; `page`, `cvRemoval`, browser
- [x] 27: `app/privacy/page.tsx`; `page`, review
- [x] 28: `app/components/mockInterview/landingContent.ts`, `app/mock-interview/layout.tsx`; `MockInterviewLanding`, `layout`, browser
- [x] 29: `app/components/home/guestFeatures.ts`, `app/profile/DownloadDataSection.tsx`; their suites, review
- [x] 30: `app/api/interview/start/route.ts`; `start-limits`, `page.limits`
- [x] 31: same files; same suites, browser
- [x] 32: `app/mock-interview/MockInterviewApp.tsx`; `page.limits`, browser (stored 300-character role)
- [x] 33: `app/api/interview/start/route.ts`, `lib/interview/setupPrefill.ts`; `start-limits`

## Known issues
- Not run against a real MongoDB, search index, mail service or Google sign-in. That is why both flags are off by default; the owner's test is in QUICK_START.md.
- Without `CRON_SECRET` there is no automatic retry and no late sweep.
- Some behaviour tests were written with or after the code. For part 1, key lines were broken one at a time to check that the tests notice.
- The admin flag cache means a switched flag can take up to 30 seconds to show, as for every flag.
