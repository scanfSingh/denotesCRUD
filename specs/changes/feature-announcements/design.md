# Design: feature-announcements

## Approach
Announcements are documents in a new `announcements` collection. Users read the newest 20 published ones through server actions; read state is a `announcementsLastReadAt` Date on the user document, so unread count is a single `countDocuments({status:"published", publishedAt:{$gt:lastReadAt}})`. Admin CRUD is a separate "use server" file that calls `isCurrentUserAdmin()` first in every action. Pure logic (validation, link check, unread math, label/date formatting, email content) lives in `lib/announcements/*` so it is unit-testable without Next.

**Email sending: cron-driven drain, not inline in the publish action (decision).** Vercel functions have a hard duration limit (10s on Hobby by default) and a Resend call per user is ~200-500ms; sending hundreds inline from a server action risks a timeout mid-run and a spinning admin UI. So Publish only persists the announcement with `email.status = "queued"` and the recipient snapshot count, which is instant and cannot fail on provider problems. A new route `app/api/cron/announcement-emails/route.ts`, authorised with `CRON_SECRET` exactly like the practice cron, drains queued announcements in bounded batches (batch of 10 concurrent, per-run cap default 200 via `ANNOUNCEMENT_EMAIL_CAP`, clamped 1..1000). A second `vercel.json` cron entry is added (daily, 14:00 UTC; Hobby plans allow daily crons). To avoid a day's wait the admin table shows a "Send now" button on queued/partial rows that calls an admin-only server action running the same engine with a smaller cap (default 40) and a time budget (it stops starting new batches after 8 s elapsed). Same engine, three entry points share one idempotency mechanism, so overlaps are safe.

**Idempotency.** Collection `announcementEmails` with unique index `{announcementId:1, userId:1}`. Before sending, the engine inserts a row (`status:"claimed"`); a duplicate-key error means another run owns it, so skip. On success it sets `status:"sent"`, `sentAt`; on failure it deletes the claim so a later run retries (same pattern as `claimReminder`/`releaseReminder`). The announcement's `email.sentCount` is recomputed from `countDocuments` on the log when a run ends, and `email.status` becomes `sent` when there are no remaining candidates, else `partial`. TTL is not applied to this log (it is the permanent once-only record).

**Not configured.** The engine checks `isEmailConfigured()`, `signAnnouncementUnsubscribeToken` secret presence, and `announcements.email` flag first; if any fails it sets `email.status = "skipped_not_configured"` (flag off: `"skipped_flag_off"` displays as "In-app only") and returns a result object. All engine code is wrapped so it returns `{ok:false}` rather than throwing. Publish with the email box unticked stores `email.status = "none"` ("In-app only").

**Unsubscribe token.** New `lib/announcements/unsubscribeToken.ts` mirrors the practice token but HMACs `announce-unsub:v1:<userId>` so tokens are not interchangeable across purposes. Route `app/api/announcements/unsubscribe/route.ts` copies the practice route (GET renders page, POST for one-click) and calls `setFeatureEmailPref(userId,false)`.

**Defaults decided (self-approved).** Label chips: New / Improved / Fix. Date: "Today"/"Yesterday"/"N days ago" within 7 days, else "6 Dec" style (en-GB short, UTC). Link text max 30 chars (optional). Panel cap 20. Unread badge capped at "9+". Panel mobile breakpoint is Tailwind `md`. Panel data is fetched on mount (for the count) and refetched when opened; no polling. Recipient eligibility: `emailVerified` truthy (same predicate as `isReminderEligible` in `lib/dailyPractice/eligibility.ts`, reused if exported, else mirrored), `featureEmails !== false`, has `email`. Recipient count is computed at the moment of the form (live query) and again at send time. Unpublishing a queued/partial announcement sets email status `cancelled`, and the engine only drains announcements with `status:"published"`. Re-publishing an unpublished announcement keeps its original `publishedAt` unless it was never published; its send log persists so nobody is emailed twice. Editing text is not supported after first publish (non-goal).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `types/announcements.ts` | create | `AnnouncementLabel`, `AnnouncementStatus`, `AnnouncementEmailStatus`, `Announcement` (user view), `AdminAnnouncementRow`, `AnnouncementInput`, `SendRunResult` |
| `lib/announcements/validate.ts` | create | `validateAnnouncementInput`, `isInAppPath` |
| `lib/announcements/format.ts` | create | `formatBadge(n)` ("9+"), `formatShortDate`, `emailStatusLabel`, `readPercent` |
| `lib/announcements/store.ts` | create | Mongo access: list published, unread count, markRead, prefs, admin list, create/update status, recipient count/pages, send-log claim/release |
| `lib/announcements/unsubscribeToken.ts` | create | Purpose-scoped HMAC token (sign/verify) |
| `lib/announcements/email.ts` | create | `buildAnnouncementEmail(...)` returns subject/html/text/headers (escapes all text) |
| `lib/announcements/send.ts` | create | `runAnnouncementEmails({cap, budgetMs})` the shared engine |
| `lib/email.ts` | modify | add `sendAnnouncementEmail(to, content)` thin wrapper over `sendEmail` |
| `app/announcements-actions.ts` | create | "use server": user actions (all async exports only) |
| `app/admin-announcements-actions.ts` | create | "use server": admin actions, each starts with `isCurrentUserAdmin()` |
| `app/api/cron/announcement-emails/route.ts` | create | CRON_SECRET-guarded drain |
| `app/api/announcements/unsubscribe/route.ts` | create | GET + POST, token verified |
| `vercel.json` | modify | add second cron `/api/cron/announcement-emails` |
| `lib/db/indexes.ts` | modify | new indexes (below) |
| `lib/featureFlags.ts` | modify | `announcements` group + `navigation.announcements` |
| `lib/admin/flagMeta.ts` | modify | group label `announcements`, three FLAG_META entries (test pins keys) |
| `app/components/WhatsNew.tsx` | create | Client bell + panel |
| `app/components/Navigation.tsx` | modify | render `<WhatsNew />` in desktop bar and beside mobile menu button, gated |
| `app/components/__tests__/Navigation.test.tsx` | modify | extend only |
| `app/admin/announcements/page.tsx`, `loading.tsx` | create | Server page, loads rows + recipient count |
| `app/admin/components/AnnouncementsClient.tsx` | create | Form + table, mono-safe |
| `app/admin/components/AdminSidebar.tsx` | modify | add "Announcements" item + icon |
| `app/admin/data.ts` | modify (if pattern fits) | cached loader, else page calls action directly |
| `FEATURE_FLAGS.md`, `PRODUCTION_CHECKLIST.md`, `EMAIL_SETUP.md`, `docs/LLD.md` | modify | flags, env names, route list (docs.test pins admin routes) |

Do-not-touch: `lib/interview/*`, `app/interview-actions.ts`, `app/api/interview/*`, `app/mock-interview/*`.

## Data Model
`announcements` (new):
```
{ _id, title: string(<=80), summary: string(<=280), link?: string (in-app path), linkText?: string(<=30),
  label: "new"|"improved"|"fix", status: "draft"|"published"|"unpublished",
  createdAt, updatedAt, createdBy: userId string, publishedAt?: Date, unpublishedAt?: Date,
  email: { requested: boolean, status: "none"|"queued"|"partial"|"sent"|"skipped_not_configured"|"skipped_flag_off"|"cancelled",
           sentCount: number, targetCount: number, lastRunAt?: Date } }
```
`announcementEmails` (new, send log): `{ announcementId: ObjectId, userId: ObjectId, status: "claimed"|"sent", claimedAt, sentAt? }`.
`users` (existing, new optional fields): `announcementsLastReadAt?: Date`, `featureEmails?: boolean` (absent = on). Absent lastReadAt means every published announcement is unread; to avoid a new user seeing a flood, users with no lastReadAt are treated as read as of `createdAt` of their account (documented default; `createdAt` missing falls back to epoch).

Indexes (`lib/db/indexes.ts`):
- `announcements {status:1, publishedAt:-1}`
- `announcementEmails {announcementId:1, userId:1}` unique
- `announcements {"email.status":1, status:1}` for the drain query

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getWhatsNew()` (app/announcements-actions.ts) | session | none | `{ items: Announcement[<=20], unreadCount, featureEmails }` or empty when flag off/unauthenticated |
| `markAnnouncementsRead()` | session | none | `{ success, unreadCount:0 }` |
| `setFeatureEmailsPreference(enabled)` | session | boolean | `{ success, error? }` |
| `getAnnouncementsAdminData()` (app/admin-announcements-actions.ts) | admin | none | `{ rows: AdminAnnouncementRow[], recipientCount, emailAvailable }` |
| `saveAnnouncement(input, mode)` mode `"draft"\|"publish"` | admin | `{title, summary, link?, linkText?, label, email: boolean}` | `{ success, id?, fieldErrors? }` |
| `publishAnnouncement(id, email)` | admin | id, boolean | `{ success, error? }`; atomic `findOneAndUpdate({_id, status:{$ne:"published"}})` so double click is a no-op |
| `unpublishAnnouncement(id)` | admin | id | `{ success }` |
| `sendAnnouncementEmailsNow(id)` | admin | id | `SendRunResult` (bounded) |
| `GET /api/cron/announcement-emails` | `Authorization: Bearer CRON_SECRET` | none | JSON counts; 401 otherwise; `skipped` when flags off or not configured |
| `GET/POST /api/announcements/unsubscribe?t=` | signed token | token | HTML confirmation / JSON |

All user actions return plain objects with ObjectIds as strings and Dates as ISO strings. Admin read% is computed with `countDocuments({announcementsLastReadAt:{$gte: publishedAt}}) / countDocuments({})`.

## UI
- `WhatsNew.tsx` (`"use client"`): button `min-h-11 min-w-11` with bell svg, `aria-label="What's new, N unread"`, `aria-expanded`, `aria-haspopup="dialog"`. Panel `role="dialog"` `aria-label="What's new"`; desktop absolute `md:w-96` under the bell, mobile `fixed inset-x-0 top-16` full width, max-height with scroll. Esc and outside `mousedown` close; focus moves to the panel heading on open and back to the bell on close. List items are `<li>`; link uses `next/link`; dot is a small `rounded-sm`-free span with sr-only "Unread". Checkbox is a real `<input type="checkbox">` with label. Respects dark and `mono:` variants like the rest of Navigation. Rendered only when `session && announcements.enabled && navigation.announcements`.
- `Navigation.tsx`: a single `<WhatsNew />` placement in the desktop right cluster and one in the mobile cluster next to `ThemeToggle`.
- Admin: `page.tsx` (server component) feeds `AnnouncementsClient` (`"use client"`): form on top, table below, `ConfirmDialog` for unpublish. Mono-safe: no `rounded-full`, no `<nav>`, no gradients, no `text-slate-500/600`, no console or logger in `app/admin`; status chips use bordered square badges with text (not colour alone). Errors via `role="alert"`.

## Feature Flag / Env
Flags (all default on, `!== "false"`; documented in FEATURE_FLAGS.md; `announcements.email` needs `announcements.enabled`; `navigation.announcements` needs `announcements.enabled`):
- `announcements.enabled` = `NEXT_PUBLIC_FF_ANNOUNCEMENTS` (master: panel data, admin page actions, unsubscribe route, cron)
- `announcements.email` = `NEXT_PUBLIC_FF_ANNOUNCEMENTS_EMAIL`
- `navigation.announcements` = `NEXT_PUBLIC_FF_NAV_ANNOUNCEMENTS`

Env: reuses `CRON_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM_RESEND`, `NEXTAUTH_URL` (absolute URLs), auth secret for tokens. One new optional var: `ANNOUNCEMENT_EMAIL_CAP` (default 200, clamped 1..1000), documented in FEATURE_FLAGS.md and EMAIL_SETUP.md. Names only in PRODUCTION_CHECKLIST.md.
