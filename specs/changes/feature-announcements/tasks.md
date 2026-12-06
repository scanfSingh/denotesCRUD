# Tasks: feature-announcements

## Implementation Checklist
- [ ] Create `types/announcements.ts` (labels, statuses, email statuses, `Announcement`, `AdminAnnouncementRow`, `AnnouncementInput`, `SendRunResult`)
- [ ] Add `announcements` group (`enabled`, `email`) and `navigation.announcements` to `lib/featureFlags.ts`
- [ ] Add group label and three entries to `lib/admin/flagMeta.ts`; run flagMeta test
- [ ] Add the three indexes to `lib/db/indexes.ts`
- [ ] Create `lib/announcements/validate.ts` (`validateAnnouncementInput`, `isInAppPath`)
- [ ] Create `lib/announcements/format.ts` (`formatBadge`, `formatShortDate`, `emailStatusLabel`, `readPercent`)
- [ ] Create `lib/announcements/unsubscribeToken.ts` (purpose-scoped HMAC)
- [ ] Create `lib/announcements/email.ts` (`buildAnnouncementEmail`, escape all text, List-Unsubscribe headers)
- [ ] Add `sendAnnouncementEmail` to `lib/email.ts`
- [ ] Create `lib/announcements/store.ts` (user reads, markRead, pref, admin list, status transitions, recipient count and paging, send-log claim/release)
- [ ] Create `lib/announcements/send.ts` (`runAnnouncementEmails`, batches of 10, cap, time budget, never throws)
- [ ] Create `app/announcements-actions.ts` ("use server", async exports only): `getWhatsNew`, `markAnnouncementsRead`, `setFeatureEmailsPreference`
- [ ] Create `app/admin-announcements-actions.ts` ("use server", async exports only, admin check first in each): data, save, publish, unpublish, send now
- [ ] Create `app/api/cron/announcement-emails/route.ts` (CRON_SECRET, flags, not-configured skip)
- [ ] Create `app/api/announcements/unsubscribe/route.ts` (GET and POST)
- [ ] Add second cron entry to `vercel.json`
- [ ] Create `app/components/WhatsNew.tsx` (bell, badge, panel, focus, Esc/outside click, mark read, preference checkbox)
- [ ] Wire `<WhatsNew />` into `app/components/Navigation.tsx` (desktop and mobile), gated by session and flags
- [ ] Create `app/admin/components/AnnouncementsClient.tsx` (form, table, confirm unpublish, send now)
- [ ] Create `app/admin/announcements/page.tsx` and `loading.tsx`
- [ ] Add "Announcements" item and icon to `app/admin/components/AdminSidebar.tsx`
- [ ] Write unit tests per `test.md` (extend `Navigation.test.tsx`, do not weaken; update `AdminSidebar.test.tsx` item count if pinned)
- [ ] Update `FEATURE_FLAGS.md` (three flags, `ANNOUNCEMENT_EMAIL_CAP`), `EMAIL_SETUP.md`, `docs/LLD.md` (`/admin/announcements`, new routes), `PRODUCTION_CHECKLIST.md` (flags and env names only; cron entry)
- [ ] Run `npx tsc --noEmit`, `npm test`, `npm run build`

## Notes
- Order: types, flags, indexes, lib, actions/API, components, pages, docs.
- "use server" files may export only async functions: keep types, constants and helpers in `types/` and `lib/`, and export nothing else from the two action files (a type-only export is erased, but do not export constants).
- Admin tree must pass `monoSafe.test.ts`: no `rounded-full`, `<nav>`, gradients, `text-slate-500/600`, `console.` or logger calls under `app/admin` (log in the action files under `app/`, not `app/admin/`).
- Do not touch the mock-interview files; no AI calls.
- Seeding an initial announcement is NOT done automatically (no migration, no seed script). The owner publishes the first one from `/admin/announcements`.
- Hobby-plan cron is daily only; "Send now" in admin covers urgency.
- Tests mock `@/lib/mongodb`, `@/lib/auth`/`getCurrentUserId`, `isCurrentUserAdmin`, and `@/lib/email` (or `fetch` for Resend). Never hit real services.
