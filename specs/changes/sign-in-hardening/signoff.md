# Signoff: sign-in-hardening

Generated: 2026-12-30 (UTC)
Branch: feature/sign-in-hardening

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks | ✅ | All ticked |
| 2 Spec conformance | ✅ | One file outside the design's list: `specs/changes/java-common-flag/roadmap.md`, where a guard test requires every exported action |
| 3 Acceptance criteria | ✅ | No test skipped or weakened |
| 4 Safety and hygiene | ✅ | No secrets, debug code, new environment variables or dependencies |
| 5 Jest | ✅ | 462 suites, 6,132 tests |
| 6 tsc and build | ✅ | Both exit 0 |

Browser check on the production build with an in-memory database and faked mail and Google: 78 checks pass, with several users, devices and sources.

## Acceptance Criteria
- [x] AC-0.1 to 0.8 — `lib/auth.ts`, `lib/account/googleAccount.ts`, `lib/account/confirmation.ts`, `app/privacy/page.tsx`
- [x] AC-1.1 to 1.9 — `lib/security/passwordAttempts.ts`, `lib/security/authRateLimit.ts`, `lib/auth.ts`, `app/actions.ts` (`updateUserProfile`), `app/login/page.tsx`, `app/profile/page.tsx`
- [x] AC-2.1 to 2.11 — `app/actions.ts` (`registerUser`), `lib/account/confirmation.ts`, `lib/account/googleAccount.ts`, `app/verify-email/`, `app/api/auth/verify-email/route.ts`
- [x] AC-3.1 to 3.9 — `lib/account/passwordReset.ts`, `lib/account/findByAddress.ts`, `app/forgot-password/page.tsx`, `app/reset-password/`
- [x] AC-4.1 to 4.7 — `lib/analytics/cleanEventUrl.ts`, `app/components/SiteAnalytics.tsx`, `next.config.js`
- [x] AC-5.1 to 5.7 — `lib/account/createAccount.ts`, `lib/db/indexes.ts`, `scripts/report-duplicate-emails.js`

The test for each criterion is in `test.md`.

## Known issues
- Real mail, Google and Vercel Analytics are checked by the owner after release (proposal, assumption 12).
- The published privacy page was checked by its test, not in the browser.
