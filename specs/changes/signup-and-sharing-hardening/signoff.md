# Signoff: signup-and-sharing-hardening

Generated: 2026-12-29T16:27:44Z
Branch: fix/signup-and-sharing-hardening (HEAD b46a861, base 1a8c789)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | A1 to A8 and B1 to B10 have code in the diff; C1 and C2 ticked after the checks below passed |
| 2 Spec conformance | ✅ | Changed files match the Impacted Files table; contracts, data model and wording match design.md |
| 3 Acceptance criteria | ✅ | See below; no test removed, skipped or weakened |
| 4 Safety and hygiene | ✅ | Card actions check the session; no secrets, debug output, new env var, flag or dependency |
| 5 Jest | ✅ | 362 suites, 4528 tests passed in two shards, run by the lead on this HEAD. The reviewer ran the 14 suites (179 tests) around the last commit: all passed |
| 6 tsc and build | ✅ | Both exit 0, run by the lead on this HEAD; the reviewer repeated `tsc` |

End-to-end check: 24 of 24 passed on a production build of this HEAD, in Chrome, run by the lead. The reviewer ran the same check on the preceding commit d72891e, where it also passed. The database was an in-memory stand-in that speaks the MongoDB protocol, not a real mongod, and mail requests were intercepted.

## Acceptance Criteria
### Section 1: signup and mail
- [x] 1.1 One address parser: `lib/security/emailAddress.ts:27`; test `emailAddress.test.ts`
- [x] 1.2 Signup uses the parsed address: `app/actions.ts:145`; test `actions.signup-limits.test.ts`; end-to-end
- [x] 1.3 Signup limits: `app/actions.ts:123`, `:147`; test `actions.signup-limits.test.ts`; end-to-end (address limit)
- [x] 1.4 Password reset address and limits: `app/actions.ts:3061-3063`; test `actions.password-reset.test.ts`
- [x] 1.5 Resend and invites use the parser: `app/actions.ts:239`, `lib/invites/token.ts:66`; tests `resendVerification.test.ts`, `token.test.ts`
- [x] 1.6 Mail sender: `lib/email.ts:114`; test `email.recipient.test.ts`, both providers
- [x] 1.7 Sign-in unchanged: `lib/auth.ts` and `app/login/page.tsx` have no diff (by review, as test.md notes)

### Section 2: report card image
- [x] 2.1 Response headers: `app/u/[slug]/opengraph-image.tsx:18-35`; test `opengraph-image.test.tsx`; 200, 404 and 429 also end-to-end
- [x] 2.2 Versioned URL: `lib/reportCard/urls.ts:10`, `app/u/[slug]/page.tsx:19`, `app/report-card-actions.ts:80`, `:148`; tests `urls.test.ts`, `page.test.tsx`, `report-card-actions.test.ts`. The image route does not read `v` (by review)
- [x] 2.3 One `og:image`: `app/u/[slug]/page.tsx:19`; end-to-end on the rendered page

### Section 3: report card link and dialog
- [x] 3.1 Link built from the format, format stored: `lib/reportCard/store.ts:50-60`; test `store.test.ts`
- [x] 3.2 Link kept while it fits: `lib/reportCard/link.ts:21`; tests `link.test.ts`, `store.test.ts`
- [x] 3.3 Confirmed change in one write: `lib/reportCard/store.ts:70-88`; test `store.test.ts`; end-to-end
- [x] 3.4 Simultaneous saves: `lib/reportCard/store.ts:46-95`; test `store.test.ts`, every pair of formats
- [x] 3.5 Card served only when its link fits: `lib/reportCard/store.ts:125`, `app/report-card-actions.ts:78`; tests `store.test.ts`, `report-card-actions.test.ts`; end-to-end
- [x] 3.6 Cleared details removed: `lib/reportCard/store.ts:74-83`; test `store.test.ts`
- [x] 3.7 Dialog: `app/components/home/ShareReportCardDialog.tsx`; test `ShareReportCardDialog.test.tsx`; main flow end-to-end
- [x] 3.8 Private fields stay on the server: `lib/reportCard/store.ts:126`, `app/report-card-actions.ts:144`; tests `store.test.ts`, `report-card-actions.test.ts`
- [x] 3.9 Default name: `lib/reportCard/snapshot.ts:28`, `lib/reportCard/link.ts:29`; tests `defaultName.test.ts`, `store.test.ts`

## Known issues
- The 500 image response is covered by unit tests only.
