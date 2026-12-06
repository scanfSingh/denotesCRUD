# Signoff: feature-announcements

Generated: 2026-12-06T17:11:01Z
Branch: feature/feature-announcements

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All tasks ticked |
| 2 Spec conformance | ✅ | No interview files touched; actions exports all async |
| 3 Acceptance criteria | ✅ | Tests exist per test.md; Navigation/AdminSidebar tests extended only (counts five->six, mock made patchable) |
| 4 Safety & hygiene | ✅ | Admin actions check admin first; no console/TODO; env vars documented |
| 5 Jest | ✅ | 274 suites, 2763 tests pass |
| 6 tsc + build | ✅ | Both exit 0 |

## Acceptance Criteria
- [x] Bell, panel, preference — `app/components/WhatsNew.tsx`, `app/components/Navigation.tsx` (showWhatsNew), tests in `WhatsNew.test.tsx`, `Navigation.test.tsx`
- [x] Admin-only actions, sidebar — `app/admin-announcements-actions.ts` (isCurrentUserAdmin first), `AdminSidebar.tsx`
- [x] Validation, in-app links only — `lib/announcements/validate.ts` (isInAppPath rejects absolute, //, backslash, control chars)
- [x] Idempotent send — `lib/announcements/send.ts` claimSend before send, releaseSend on failure; unique index `lib/db/indexes.ts:36`
- [x] Unconfigured email never throws — `send.ts` skipped_not_configured; runAnnouncementEmails catches all
- [x] Cron CRON_SECRET bearer auth — `app/api/cron/announcement-emails/route.ts`
- [x] Unsubscribe route with scoped token — `app/api/announcements/unsubscribe/route.ts`
- [x] Flags, docs, vercel.json cron

## Deviations judged
- (a) Unsubscribe not gated by announcements.enabled: ACCEPTED (opt-out links must keep working).
- (b) Bell mounted twice (two fetches): ACCEPTED (minor perf cost; only one cluster visible per breakpoint).
- (c) skipped_* statuses terminal: ACCEPTED (admin can republish/re-queue; documented behaviour).
- (d) Send-log claims never expire: ACCEPTED (guarantees at-most-once; failed sends release the claim; a crash mid-send leaves a claim, favouring no duplicate over retry).

## Known issues
Manual check needed: responsive layout (dropdown vs sheet) and 44px targets not verifiable in jsdom (per test.md Notes).
